// Our Family Album. index.html holds the tree; pages.json holds the story cards,
// books/ holds the family lines and everyone in them, people.json is the search list.
{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const view = $('#view'), raw = JSON.parse($('#raw').textContent), LETTER = JSON.parse($('#letter').textContent);
// The GitHub copy of the album is locked. lock.js opens it and supplies window.Album; the Claude copy has none.
const Lock = window.Album || null;
const SIDE = LETTER.side, SIDES = SIDE.people, SIDE_PAGES = new RegExp('^(' + SIDE.pages.join('|') + ')'); // the side of the family that stays folded until it is chosen
const small = matchMedia('(max-width: 1079px)');
const st = { id: LETTER.start, both: false, q: '' };
const say = (t) => { $('#say').textContent = t; };

// ---- a tiny template reader: {{value}}, <sc-if>, <sc-for>
const get = (x, p) => p.split('.').reduce((o, k) => o?.[k], x);
function fill(t, x) {
  let o = '', i = 0, m; const re = /<sc-(for|if)\b([^>]*)>|\{\{\s*([\w.]+)\s*\}\}/g;
  while (re.lastIndex = i, m = re.exec(t)) {
    o += t.slice(i, m.index);
    if (m[3]) { o += esc(get(x, m[3])); i = re.lastIndex; continue; }
    const tag = 'sc-' + m[1], r2 = new RegExp('<(/?)' + tag + '\\b[^>]*>', 'g'); let d = 1, n; const from = r2.lastIndex = re.lastIndex;
    while (d && (n = r2.exec(t))) d += n[1] ? -1 : 1;
    const inner = t.slice(from, n.index), v = get(x, m[2].match(/(?:list|value)="\{\{\s*([\w.]+)/)[1]);
    if (m[1] === 'if') { if (v) o += fill(inner, x); }
    else { const as = m[2].match(/as="(\w+)"/)[1]; (v || []).forEach((e) => { o += fill(inner, { ...x, [as]: e }); }); }
    i = r2.lastIndex;
  }
  return o + t.slice(i);
}
const cache = {};
const load = (u) => cache[u] ||= Lock ? Lock.load(u).catch((e) => { delete cache[u]; throw e; }) : fetch(u).then((r) => { if (!r.ok) throw Error(r.status); return r.json(); }).catch((e) => { delete cache[u]; throw e; });

// ---- the family tree
function treeHtml() {
  if (small.matches) return fill($('#narrow').innerHTML, { open: st.both });
  const front = LETTER.front, b = st.both;
  const people = raw.filter((p) => b || !SIDES.includes(p.id)).map((p) => ({ ...p, x: b ? p.x : front[p.id] ?? p.x, on: String(st.id === p.id), exp: p.id === SIDE.key ? String(b) : undefined, border: '4px solid ' + (st.id === p.id ? '#7A2F1C' : '#F1E2BE') }));
  const earlier = (b ? LETTER.earlier.both : LETTER.earlier.front).map(([x, l, k]) => ({ x, label: 'Earlier ' + l, href: '#Back' + k }));
  return fill($('#wide').innerHTML, { both: b, front: !b, people, sel: people.find((p) => p.id === st.id) || people[0], earlier }).replace(/ aria-expanded=""/g, '');
}
function drawTree(focus) {
  view.innerHTML = treeHtml(); letter(); ready('Our Family Album');
  const q = $('[data-search]'); q.value = st.q; if (st.q) search();
  if (focus) $(focus)?.focus({ preventScroll: true });
}
const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
let folded = store.get('album-letter') === 'folded';
function letter() {
  const d = document.createElement('div'); d.className = 'letter';
  d.innerHTML = folded ? `<button type="button" class="quiet small" data-letter>Read ${esc(LETTER.from)}’s letter</button>` : `<section class="slip" aria-label="A letter from ${esc(LETTER.from)}">${LETTER.text.map((t) => `<p>${esc(t)}</p>`).join('')}<p class="sign">Love, ${esc(LETTER.from)}</p><button type="button" class="quiet small" data-letter>Fold the letter away</button></section>`;
  const m = $('[data-tree]'); m ? m.prepend(d) : $('[data-results]').after(d);
}
function fit() {
  const z = $('[data-zoom]'); if (!z) return;
  z.style.zoom = Math.min(1, (z.parentElement.clientWidth - parseFloat(getComputedStyle(z.parentElement).paddingLeft) * 2) / z.offsetWidth * (z.currentCSSZoom || 1)) || 1;
}
let wholeAsTree = false;
const wholeSwitch = (l) => `<p class="row" style="justify-content:center;margin:0 0 20px"><button type="button" class="btn" data-wholeview>${l}</button></p>`;
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let findN = 0;
async function search() {
  const box = $('[data-results]'), words = plain(st.q).split(/[\s,]+/).filter(Boolean), n = ++findN, rest = $('[data-tree]') || null;
  const after = rest ? [rest] : [...(box.parentElement.children)].filter((e) => e !== box && e.tagName !== 'HEADER');
  after.forEach((e) => { e.hidden = words.length > 0; }); box.hidden = !words.length;
  if (!words.length) return fit();
  let all; try { all = await load('people.json'); } catch { box.innerHTML = '<div class="slip"><p>The names didn’t load. Check your connection and type again.</p></div>'; return; }
  if (n !== findN) return;
  const hits = [], year = words.filter((w) => /^\d{4}$/.test(w)), text = words.filter((w) => !/^\d{4}$/.test(w)); 
  for (const p of all) {
    const nm = plain(p[1]), pl = nm + ' ' + plain(p[3]); if (!text.every((w) => pl.includes(w)) || !year.every((y) => p[2].includes(y))) continue;
    hits.push([text.every((w) => nm.split(/[\s“”"]+/).some((z) => z.startsWith(w))) ? 0 : text.every((w) => nm.includes(w)) ? 1 : 2, p[0].startsWith('p-') ? 1 : 0, p]);
  }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2][1].localeCompare(b[2][1]));
  const line = hits.length ? `${hits.length} ${hits.length === 1 ? 'person' : 'people'} found` + (hits.length > 60 ? '. Showing the first 60. Add a town or a year to narrow it down.' : '') : 'No one found. Try a last name, a town or a year.';
  box.innerHTML = `<div class="slip"><p>${line}</p></div><ul>` + hits.slice(0, 60).map(([, , p]) => `<li><a href="#${p[0].startsWith('tree~') ? 'tree" data-live="' + esc(p[0].slice(5)) : esc(p[0])}"><b>${esc(p[1])}</b><small>${esc(p[2])}</small></a></li>`).join('') + '</ul>';
  say(line);
}

// ---- family lines and the cards inside them
const STAMP = { 'Backed by records': ['#2F5D4A', '#F6E8C8'], 'Family tree only': ['#E8D5A8', '#2E1D10'], 'Not proven': ['#7A2F1C', '#FBF0D6'] };
const ARTS = ['loom', 'tent', 'ship', 'hills', 'chapel', 'field', 'croft', 'frame'];
function bookHtml(B, id) {
  const who = (i) => { const p = B.P[i] || B.X[i]; if (!p) return { n: '', y: '' }; return { n: p.n, y: p.y, h: p.h, own: !!p.h, btn: !p.h && !!B.P[i], txt: !p.h && !B.P[i], ref: '#p-' + i }; };
  const p = id && B.P[id], c = p || { rel: [], p: [], r: [] }, col = (s) => STAMP[s] || [];
  const card = { ...c, sb: col(c.s)[0], sc: col(c.s)[1], hasr: c.r.length > 1, p: c.p.map((t) => ({ t })), rel: c.rel.map(([l, ids]) => ({ l, p: ids.map(who).filter((q) => q.n) })) };
  ARTS.forEach((a) => { card['art_' + a] = !c.face && (c.a || 'field') === a; });
  card.hasface = !!c.face;
  return fill(B.html, { line: !p, card: !!p, c: card,
    gens: B.L.map((g) => ({ ...g, a: who(g.a), b: who(g.b), hasb: !!g.b, hask: !!g.k.length, k: g.k.map(who), sb: col(g.s)[0], sc: col(g.s)[1] })),
    fams: B.F.map((f) => ({ h: f.h, t: f.t, c: f.c.map((r) => ({ p: r.map(who) })) })) });
}

// ---- moving between pages
let here = '', person = null, went = false, first = true, runN = 0; const spot = {};
async function route() {
  const h = decodeURIComponent(location.hash.slice(1)).split('~')[0] || 'tree', back = !went && !first; went = false; const run = ++runN; Lock?.keep(h);
  let title = 'Our Family Album', who = null, html;
  try {
    if (h === 'tree') { here = h; person = null; drawTree(); }
    else {
      if (h.startsWith('p-')) {
        const id = h.slice(2), all = await load('people.json'), was = B0?.P[id] && !B0.P[id].h ? B0k : all.find((p) => p[0] === h)?.[4];
        if (!was) throw Error('none');
        const B = await load(`books/${was}.json`); if (run !== runN) return; B0 = B; B0k = was;
        html = bookHtml(B, id); title = B.P[id].n; who = { key: h, name: title }; if (SIDE_PAGES.test('Back' + was)) st.both = true;
      } else if (h.startsWith('Back')) {
        const B = await load(`books/${h.slice(4)}.json`); if (run !== runN) return; B0 = B; B0k = h.slice(4); html = bookHtml(B, null); title = B.title;
      } else {
        if (!/^\w+$/.test(h)) throw Error('none');
        const p = (await load('pages.json'))[h]; if (!p) throw Error('none'); if (run !== runN) return; html = p.html; title = p.title;
        if (h !== 'Whole') { const k = h.replace(/Scrapbook$/, ''); const pp = (await load('people.json')).find((x) => x[0] === k); if (run !== runN) return; who = { key: k, name: pp ? pp[1] : title }; }
      }
      if (SIDE_PAGES.test(h)) st.both = true;
      here = h; person = who; view.innerHTML = html;
      if (h === 'Whole' && small.matches) {
        let z = $('[data-zoom]', view); while (!z.matches('main')) z = z.parentElement; const n = z.parentElement;
        if (wholeAsTree) n.firstElementChild.insertAdjacentHTML('afterbegin', wholeSwitch('See it as a list'));
        else { n.innerHTML = '<main>' + wholeSwitch('See it as a tree') + (await load('pages.json')).Whole.low + '</main>'; n.style.padding = '34px 0'; }
      }
      ready(title);
    }
  } catch (e) {
    if (run !== runN) return;
    here = h; person = null;
    view.innerHTML = `<div class="wait"><h1 tabindex="-1" style="font-size:30px">${e.message === 'none' ? 'That card isn’t in the album.' : 'This page didn’t open.'}</h1><p class="row" style="justify-content:center">${e.message === 'none' ? '' : '<button type="button" class="btn" data-retry>Try again</button>'}<a class="quiet" href="#tree">The family tree</a></p></div>`;
  }
  scrollTo(0, back ? spot[h] || 0 : 0);
  if (!first) { const t = $('h1', view); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } }
  first = false;
}
let B0 = null, B0k = '';
function ready(title) {
  document.title = title === 'Our Family Album' ? title : title + ' | Our Family Album';
  const m = $('main', view); if (m) m.id = 'content';
  const nav = $('nav', view); if (nav && person) { const a = document.createElement('a'); a.href = '#tree'; a.dataset.find = ''; a.textContent = 'Find someone'; a.className = 'quiet small'; a.style.border = 0; nav.append(a); }
  $$('main img[alt]:not([alt=""])', view).forEach((i) => { if (i.closest('a,button')) return; i.classList.add('zoomable'); i.tabIndex = 0; i.setAttribute('role', 'button'); i.setAttribute('aria-label', 'Make larger: ' + i.alt); });
  Lock?.pics(view); fit(); memories(); if (draft && person?.key === draft.key) { const t = $('[data-mem]'); if (t) t.value = draft.mem || ''; }
}

// ---- download everything the family has added: a zip holding a readable page, the raw JSON and the photos
const CRCT = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc32 = (u8) => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRCT[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const utf8 = (s) => new TextEncoder().encode(s);
function zipStore(files) { // no compression: photos are already compressed, and this needs no library
  const parts = [], dir = []; let off = 0;
  for (const f of files) {
    const nm = utf8(f.name), c = crc32(f.data), n = f.data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, 0x2821, true); h.setUint32(14, c, true); h.setUint32(18, n, true); h.setUint32(22, n, true);
    h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nm, f.data);
    const d = new DataView(new ArrayBuffer(46));
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x0800, true); d.setUint16(10, 0, true);
    d.setUint16(12, 0, true); d.setUint16(14, 0x2821, true); d.setUint32(16, c, true); d.setUint32(20, n, true); d.setUint32(24, n, true);
    d.setUint16(28, nm.length, true); d.setUint32(42, off, true);
    dir.push(new Uint8Array(d.buffer), nm);
    off += 30 + nm.length + n;
  }
  const dsz = dir.reduce((a, x) => a + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, dsz, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
let WHO = null;
const whoIs = async (k) => { WHO ||= Object.fromEntries((await load('people.json')).map((p) => [p[0], p[1]])); return WHO[k] || WHO['p-' + k] || k; };
function exportPage(list) {
  const body = list.map((m) => `<article><h2>${esc(m.name)}</h2>`
    + (m.when ? `<p class="when">${esc(m.when)}</p>` : '')
    + (m.text ? `<p>${esc(m.text).replace(/\n+/g, '</p><p>')}</p>` : '')
    + (m.cap ? `<p class="cap">${esc(m.cap)}</p>` : '')
    + (m.files || []).filter((f) => f._file).map((f) => f.pdf
        ? `<p><a href="photos/${esc(f._file)}">${esc(f.name || 'Document')}</a></p>`
        : `<p><img src="photos/${esc(f._file)}" alt="${esc(m.cap || ('Photo added for ' + m.name))}"></p>`).join('')
    + `<p class="by">Added by ${esc(m.by || 'the family')}${m.at ? ' on ' + new Date(m.at).toLocaleDateString() : ''}</p></article>`).join('\n');
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Our Family Album \u2014 the memories</title><style>
body{max-width:40rem;margin:0 auto;padding:2rem 1.2rem;font:18px/1.6 Georgia,serif;color:#2A1B10;background:#F6EEDC}
h1{font-size:1.7rem}article{border-top:2px solid #C3A772;padding:1.4rem 0}h2{font-size:1.15rem;margin:0 0 .3rem}
.when,.by,.cap{font-size:.86rem;color:#6B513A;margin:.3rem 0}img{max-width:100%;height:auto;border:1px solid #C3A772}
</style></head><body><h1>Our Family Album \u2014 the memories</h1>
<p>Everything the family has written into the album, saved on ${esc(new Date().toLocaleDateString())}. The photos are in the <code>photos</code> folder beside this page.</p>
${body || '<p>No memories have been added yet.</p>'}</body></html>`;
}
async function exportAll(btn) {
  const was = btn.textContent; btn.disabled = true; btn.textContent = 'Gathering\u2026';
  try {
    const list = mems.slice().sort((a, b) => (a.at || 0) - (b.at || 0));
    for (const m of list) m.name = await whoIs(m.person);
    const files = [], used = {};
    for (const m of list) for (const f of (m.files || [])) {
      try {
        const b = Lock ? await Lock.grab(f.id) : await (await fetch('/_blob/' + f.id)).blob();
        let n = (f.name || (m.name + '-' + f.id.slice(0, 6))).replace(/[^\w.-]+/g, '-').slice(0, 80);
        if (!/\.[a-z0-9]{2,4}$/i.test(n)) n += '.' + ((b.type.split('/')[1] || 'bin').replace('jpeg', 'jpg'));
        while (used[n]) n = n.replace(/(\.[^.]+)$/, '-x$1');
        used[n] = 1; f._file = n;
        files.push({ name: 'photos/' + n, data: new Uint8Array(await b.arrayBuffer()) });
      } catch { f._file = null; }
    }
    files.push({ name: 'memories.html', data: utf8(exportPage(list)) });
    files.push({ name: 'memories.json', data: utf8(JSON.stringify(list.map(({ _file, ...m }) => m), null, 2)) });
    const u = URL.createObjectURL(zipStore(files)), a = document.createElement('a');
    a.href = u; a.download = 'our-family-album-memories.zip'; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
    btn.textContent = 'Saved to your downloads';
    setTimeout(() => { btn.textContent = was; btn.disabled = false; }, 2600);
  } catch (e) {
    btn.textContent = 'It didn\u2019t save. Try again.'; setTimeout(() => { btn.textContent = was; btn.disabled = false; }, 2600);
  }
}

// ---- photos and memories from the family
let db = null, assets = null, mayWrite = null, mems = [], memState = 'wait', editing = null, draft = null, asking = null;
const canAdd = () => !!db && mayWrite !== false;
function memories() {
  if (!person) return; $('.family', view)?.remove();
  const mine = mems.filter((m) => m.person === person.key).sort((a, b) => (a.at || 0) - (b.at || 0)); if (!mine.length) return;
  const s = document.createElement('section'); s.className = 'family';
  s.innerHTML = '<h2>From the family</h2><div class="mems">' + mine.map((m) => `<article class="slip" data-m="${esc(m.id)}">` +
    (Array.isArray(m.files) ? m.files : []).filter((f) => /^[\w-]+$/.test(f?.id)).map((f) => f.pdf ? `<a class="quiet small" ${Lock ? `data-doc="${f.id}"` : `href="/_blob/${f.id}"`} target="_blank" rel="noopener">Open ${esc(f.name || 'the document')}</a>` : `<img ${Lock ? Lock.src('mem:' + f.id) : `src="/_blob/${f.id}"`} loading="lazy" class="zoomable" tabindex="0" role="button" alt="${esc(m.cap || 'Photo of or about ' + person.name)}" aria-label="Make larger: ${esc(m.cap || 'photo')}">`).join('') +
    (m.cap ? `<p><i>${esc(m.cap)}</i></p>` : '') + (m.text ? `<p>${esc(m.text)}</p>` : '') + (m.by || m.when ? `<p class="by">${esc([m.by, m.when].filter(Boolean).join(', '))}</p>` : '') +
    (canAdd() ? asking === m.id ? `<div class="row"><span>Remove this for good?</span><button type="button" class="btn small" data-yes>Remove</button><button type="button" class="quiet small" data-no>Keep it</button></div>` : `<div class="row"><button type="button" class="quiet small" data-edit>Edit</button><button type="button" class="quiet small" data-del>Remove</button></div>` : '') + '</article>').join('') + '</div>';
  $('main', view)?.append(s); Lock?.pics(s);
}
(async () => {
  try {
    const use = Lock ? Lock.use : window.claude?.use; if (!use) { memState = 'off'; return; }
    [db, assets] = await Promise.all([use('db'), use('assets')]); const user = await use('user');
    if (user?.can) mayWrite = await user.can('data.write');
    if (!db) { memState = 'off'; return; }
    db.collection('memories').onSnapshot((s) => { mems = s.docs.map((d) => ({ ...d.data(), id: d.id })); memState = 'on'; memories(); const g = $('#getall'); if (g) g.hidden = !mems.length; }, () => { memState = 'off'; });
  } catch { memState = 'off'; }
})();
const add = $('#add'), F = { text: $('#mText'), file: $('#mFile'), cap: $('#mCap'), when: $('#mWhen'), by: $('#mBy') };
const keep = { get: () => { try { return localStorage.getItem('album-name') || ''; } catch { return ''; } }, set: (v) => { try { localStorage.setItem('album-name', v); } catch {} } };
function openAdd(m, text) {
  editing = m || null; $('#addF').reset(); $('#mErr').textContent = '';
  $('#addT').textContent = (m ? 'Change this on ' : 'Add to ') + person.name + '’s card';
  F.text.value = m ? m.text || '' : text || ''; F.cap.value = m?.cap || ''; F.when.value = m?.when || ''; F.by.value = m ? m.by || '' : keep.get();
  const ok = canAdd(); $('#addNo').hidden = ok; $('#addYes').hidden = !ok; $('#mSave').hidden = !ok; $('#addYes').style.display = ok ? 'grid' : 'none';
  $('#mFileL').hidden = !assets || !!m; $('#mCapL').hidden = !(assets || m?.cap); add.showModal();
}
async function shrink(f) {
  if (!f.type.startsWith('image/') || /gif|svg/.test(f.type)) return f;
  try {
    const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, (Lock ? 1600 : 2200) / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob((o) => r(o || f), 'image/jpeg', Lock ? 0.82 : 0.88));
  } catch { return f; }
}
$('#addF').addEventListener('submit', async (e) => {
  e.preventDefault(); const err = $('#mErr'), btn = $('#mSave'); err.textContent = '';
  const files = [...F.file.files], text = F.text.value.trim();
  if (!text && !files.length && !editing?.files?.length) { err.textContent = 'Write a memory or choose a photo first.'; F.text.focus(); return; }
  btn.disabled = true; btn.textContent = 'Saving…'; const up = [], key = person.key;
  try {
    for (const f of files) { const pdf = f.type === 'application/pdf', b = await shrink(f), r = await assets.upload(b); up.push({ id: r.id, pdf, name: pdf ? f.name.slice(0, 120) : '' }); }
    const by = F.by.value.trim(), id = editing?.id || crypto.randomUUID();
    await db.doc('memories/' + id).set({ person: key, text, cap: F.cap.value.trim(), when: F.when.value.trim(), by, files: editing ? editing.files || [] : up, at: editing?.at || Date.now() });
    keep.set(by); draft = null; const t = $('[data-mem]'); if (t && !editing) t.value = ''; editing = null; add.close(); say('Saved to the album.');
    setTimeout(() => $('.family', view)?.scrollIntoView({ block: 'start' }), 300);
  } catch (x) {
    for (const u of up) assets?.delete(u.id).catch(() => {});
    err.textContent = x?.code === 'unsupported_type' ? x.message : Lock ? 'It didn’t save. What you wrote is still here, so check your connection and try again.' : 'It didn’t save. What you wrote is still here, so check your connection and try again. If it keeps happening, you may need an invitation to edit this album.';
  } finally { btn.disabled = false; btn.textContent = 'Save to the album'; }
});

// ---- clicks, keys and typing
const enlarge = (i) => { const d = $('#big'); d.classList.remove('full'); $('#bigZ').setAttribute('aria-pressed', 'false'); $('#bigI').src = i.currentSrc || i.src; $('#bigI').alt = i.alt; $('#bigC').textContent = i.alt; d.showModal(); };
document.addEventListener('click', async (e) => {
  const t = e.target.closest('a,button,img.zoomable'); if (!t) { if (e.target.tagName === 'DIALOG') e.target.close(); return; }
  const d = t.dataset;
  if (d.skip !== undefined) { e.preventDefault(); const m = $('#content'); if (m) { m.tabIndex = -1; m.focus(); } return; }
  if (d.close !== undefined) return t.closest('dialog').close();
  if (t.tagName === 'IMG') return enlarge(t);
  if (t.id === 'bigZ') { const on = $('#big').classList.toggle('full'); t.setAttribute('aria-pressed', on); return; }
  if (t.id === 'update') return Lock ? Lock.update() : location.reload();
  if (t.id === 'getall') return exportAll(t);
  if (d.wholeview !== undefined) { wholeAsTree = !wholeAsTree; await route(); return; }
  if (d.retry !== undefined) return route();
  if (d.find !== undefined) { e.preventDefault(); st.q = ''; went = true; location.hash = 'tree'; setTimeout(() => $('[data-search]')?.focus(), 60); return; }
  if (d.live) { e.preventDefault(); st.q = ''; st.id = d.live; if (SIDES.includes(d.live)) st.both = true; drawTree(small.matches ? `[data-bio="${d.live}"]` : `[data-pick="${d.live}"]`); if (small.matches) document.activeElement?.click?.(); document.activeElement?.scrollIntoView({ block: 'center' }); return; }
  if (d.letter !== undefined) { folded = !folded; store.set('album-letter', folded ? 'folded' : ''); drawTree('[data-letter]'); return; }
  if (d.pick) {
    const y = scrollY; if (d.pick === SIDE.key) { st.both = !st.both; st.id = st.both ? SIDE.key : LETTER.start; } else st.id = d.pick;
    drawTree(`[data-pick="${d.pick}"]`); scrollTo(0, y); const p = raw.find((q) => q.id === st.id); say(p.full + '. ' + p.bio); return;
  }
  if (d.bio) {
    const g = t.parentElement, on = t.getAttribute('aria-expanded') === 'true'; $$('.bio', g).forEach((b) => b.remove()); $$('[data-bio]', g).forEach((b) => b.setAttribute('aria-expanded', 'false'));
    if (!on) { const p = raw.find((q) => q.id === d.bio), b = document.createElement('p'); b.className = 'bio slip'; b.textContent = p.bio; g.append(b); t.setAttribute('aria-expanded', 'true'); say(p.bio); } return;
  }
  const art = t.closest('[data-m]');
  if (art) { const m = mems.find((x) => x.id === art.dataset.m); if (d.edit !== undefined) return openAdd(m); if (d.del !== undefined) { asking = m.id; memories(); $('[data-yes]')?.focus(); return; } if (d.no !== undefined) { asking = null; return memories(); }
    if (d.yes !== undefined) { t.disabled = true; try { await db.doc('memories/' + m.id).delete(); for (const f of m.files || []) assets?.delete(f.id).catch(() => {}); say('Removed.'); } catch { say('It wasn’t removed. Try again.'); } asking = null; memories(); return; } }
  if (t.tagName === 'BUTTON' && t.type === 'button' && person && view.contains(t)) return openAdd(null, $('[data-mem]')?.value);
  if (t.matches('a[href^="#"]')) went = !!Lock || t.getAttribute('href') !== '#' + here;
});
document.addEventListener('keydown', (e) => { if (e.target.matches?.('img.zoomable') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); enlarge(e.target); } });
document.addEventListener('input', (e) => { if (e.target.matches('[data-search]')) { st.q = e.target.value; search(); } if (person && e.target.matches('[data-mem]')) draft = { key: person.key, mem: e.target.value }; keepState(); });
addEventListener('scroll', () => { if (here) spot[here] = scrollY; }, { passive: true });
addEventListener('hashchange', route); addEventListener('resize', fit);
small.addEventListener('change', () => { if (here === 'tree') drawTree(); else if (here === 'Whole') route(); });

// ---- keep an unfinished memory if the page reloads for a new version
const hot = window.claude?.hot;
const keepState = () => hot?.snapshot?.(() => ({ both: st.both, id: st.id, q: st.q, draft, open: add.open && person ? { key: person.key, edit: editing?.id || null, v: [F.text.value, F.cap.value, F.when.value, F.by.value] } : null }));
async function start(d = {}) {
  if (d) { st.both = !!d.both; st.id = d.id || LETTER.start; st.q = d.q || ''; draft = d.draft || null; }
  await route(); keepState();
  if (d?.open && person?.key === d.open.key && !d.open.edit) { openAdd(null, ''); [F.text.value, F.cap.value, F.when.value, F.by.value] = d.open.v; }
}
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
