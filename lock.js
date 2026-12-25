// Opens the album. Everything in a/ is scrambled with AES-GCM; the key is only in the family link,
// after the ~ sign, and is never sent to any server. Memories are scrambled the same way before they are saved.
{
const $ = (s, r = document) => r.querySelector(s);
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const store = { get: () => { try { return localStorage.getItem('album-key') || ''; } catch { return ''; } }, set: (v) => { try { localStorage.setItem('album-key', v); } catch {} } };
const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const enc = new TextEncoder(), dec = new TextDecoder(), V = $('meta[name=build]').content;
let text = '', aes, mac;
const name = async (p) => [...new Uint8Array(await crypto.subtle.sign('HMAC', mac, enc.encode(p)))].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
const open = async (b) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, aes, b.subarray(12)));
const seal = async (b) => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, b)), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return o; };
async function file(p) { const r = await fetch(`a/${await name(p)}.bin?v=${V}`); if (!r.ok) throw Error(r.status); return open(new Uint8Array(await r.arrayBuffer())); }
const load = async (p) => JSON.parse(dec.decode(fflate.gunzipSync(await file(p))));
async function setKey(k) {
  const raw = un64(k); if (raw.length !== 32) throw Error('key');
  aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  mac = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); text = k;
}

// ---- pictures: unscrambled as they come near the screen
const made = {}, TYPE = { jpg: 'image/jpeg', png: 'image/png' };
const picture = (id) => made[id] ||= (id.startsWith('mem:') ? saved(id.slice(4)) : file('img/' + id).then((b) => new Blob([b], { type: TYPE[id.split('.').pop()] }))).then((b) => URL.createObjectURL(b)).catch((e) => { delete made[id]; throw e; });
const show = (i) => picture(i.dataset.pic).then((u) => { i.src = u; }).catch(() => { i.alt = (i.alt || 'Picture') + ' (it didn’t load)'; });
const eye = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { eye.unobserve(e.target); show(e.target); } }), { rootMargin: '900px' }) : null;
function pics(root) {
  root.querySelectorAll('img[data-pic]').forEach((i) => { i.removeAttribute('loading'); eye ? eye.observe(i) : show(i); });
  root.querySelectorAll('a[data-doc]').forEach((a) => { picture('mem:' + a.dataset.doc).then((u) => { a.href = u; }).catch(() => { a.textContent = 'This document didn’t load'; }); });
}

// ---- memories, kept in Firestore under a path nobody can guess
let F = null, box = null, base = '';
async function connect() {
  const cfg = window.ALBUM_FIREBASE; if (!cfg) return null;
  const g = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const [A, S, U] = await Promise.all([import(g + 'firebase-app.js'), import(g + 'firebase-firestore.js'), import(g + 'firebase-auth.js')]);
  const app = A.initializeApp(cfg); await U.signInAnonymously(U.getAuth(app)); box = S.getFirestore(app); F = S; base = 'albums/' + await name('space'); return F;
}
let ready = null; const link = () => ready ||= connect().catch((e) => { console.warn('Memories are offline', e); ready = null; return null; });
const PART = 900000;
async function saved(id) {
  await link(); if (!F) throw Error('offline');
  const first = (await F.getDoc(F.doc(box, `${base}/files/${id}-0`))); if (!first.exists()) throw Error('gone');
  const n = first.data().n, rest = await Promise.all(Array.from({ length: n - 1 }, (_, i) => F.getDoc(F.doc(box, `${base}/files/${id}-${i + 1}`))));
  const all = await open(new Uint8Array(await new Blob([first, ...rest].map((s) => s.data().d.toUint8Array())).arrayBuffer())), cut = all.indexOf(10);
  return new Blob([all.subarray(cut + 1)], { type: dec.decode(all.subarray(0, cut)) });
}
const DB = {
  collection: (c) => ({ onSnapshot: (ok, bad) => F.onSnapshot(F.collection(box, `${base}/${c}`), async (s) => {
    const docs = (await Promise.all(s.docs.map(async (d) => { try { const v = JSON.parse(dec.decode(await open(d.data().d.toUint8Array()))); return { id: d.id, data: () => v }; } catch { return null; } }))).filter(Boolean); ok({ docs });
  }, bad) }),
  doc: (p) => ({ set: async (v) => F.setDoc(F.doc(box, `${base}/${p}`), { d: F.Bytes.fromUint8Array(await seal(enc.encode(JSON.stringify(v)))), n: 1 }), delete: () => F.deleteDoc(F.doc(box, `${base}/${p}`)) }),
};
const FILES = {
  upload: async (b) => {
    const type = /^image\/(jpeg|png|gif|webp)$|^application\/pdf$/.test(b.type) ? b.type : null;
    if (!type || b.size > 9e6) throw Object.assign(Error(type ? 'That file is too big. Try one under 9 MB.' : 'That kind of file can’t be added. Use a photo or a PDF.'), { code: 'unsupported_type' });
    const all = await seal(new Uint8Array(await new Blob([type, '\n', b]).arrayBuffer())), id = crypto.randomUUID(), n = Math.ceil(all.length / PART);
    for (let i = n - 1; i >= 0; i--) await F.setDoc(F.doc(box, `${base}/files/${id}-${i}`), { d: F.Bytes.fromUint8Array(all.subarray(i * PART, (i + 1) * PART)), n });
    return { id };
  },
  delete: async (id) => { const s = await F.getDoc(F.doc(box, `${base}/files/${id}-0`)); for (let i = (s.exists() ? s.data().n : 1) - 1; i >= 0; i--) await F.deleteDoc(F.doc(box, `${base}/files/${id}-${i}`)); },
};
const use = async (n) => n === 'user' ? { can: async () => true } : (await link()) ? { db: DB, assets: FILES }[n] || null : null;

window.Album = {
  load, pics, use, src: (id) => `src="${BLANK}" data-pic="${id}"`,
  grab: (id) => saved(id), // raw bytes of one saved file, for the download-everything button
  keep: (h) => history.replaceState(history.state, '', `#${h}~${text}`), // the address bar always holds a link that works
  update: async () => { try { navigator.serviceWorker?.controller?.postMessage('flush'); const rs = await (navigator.serviceWorker?.getRegistrations?.() ?? []); await Promise.all([...rs].map((r) => r.update().catch(() => {}))); await Promise.all(['./', 'app.js', 'lock.js', 'config.js'].map((u) => fetch(u, { cache: 'reload' }))); } catch {} location.reload(); },
};

// ---- the front door
function ask(msg) {
  $('#view').innerHTML = '<main id="content" class="wait"><form class="slip door"><h1>This album is private</h1><p></p><label for="key">Family link</label><input id="key" autocomplete="off" autocapitalize="off" spellcheck="false"><p role="alert" class="bad"></p><button class="btn">Open the album</button></form></main>';
  $('.door p').textContent = msg; $('.door').addEventListener('submit', async (e) => { e.preventDefault(); const k = $('#key').value.trim().split('~').pop(); $('.bad').textContent = ''; if (!(await enter(k))) $('.bad').textContent = 'That link didn’t open it. Copy the whole link and paste it again.'; });
}
let inside = false;
async function enter(k) {
  let s; try { await setKey(k); s = await load('shell'); } catch (e) { if (e instanceof TypeError || /^\d+$/.test(e.message) && e.message !== '404') throw e; return false; }
  store.set(k); inside = true;
  for (const [id, h] of [['wide', s.wide], ['narrow', s.narrow]]) { const t = document.createElement('template'); t.id = id; t.innerHTML = h; document.body.append(t); }
  for (const id of ['raw', 'letter']) { const t = document.createElement('script'); t.type = 'application/json'; t.id = id; t.textContent = JSON.stringify(s[id]); document.body.append(t); }
  const a = document.createElement('script'); a.src = 'app.js?v=' + V; document.body.append(a); return true;
}
$('#share').addEventListener('click', async (e) => {
  const u = location.origin + location.pathname + '#tree~' + text, b = e.currentTarget; if (!text) return;
  try { await navigator.clipboard.writeText(u); b.textContent = 'Link copied'; } catch { b.textContent = 'Copy it from the address bar'; } setTimeout(() => { b.textContent = 'Copy the family link'; }, 4000);
});
(async () => {
  const k = decodeURIComponent(location.hash).split('~')[1] || '', old = store.get();
  try { for (const x of new Set([k, old])) if (x && await enter(x)) return; ask(k ? 'This link didn’t open the album. It may have been cut short. Paste the whole link here.' : 'To open it, paste the link you were sent.'); }
  catch { $('#view').innerHTML = '<div class="wait"><h1 style="font-size:30px">The album didn’t load</h1><p>Check your connection, then try again.</p><button type="button" class="btn" onclick="location.reload()">Try again</button></div>'; }
})();
addEventListener('hashchange', async () => { if (inside) return; const k = decodeURIComponent(location.hash).split('~')[1]; if (k) enter(k); });
}
