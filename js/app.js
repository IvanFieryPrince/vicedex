/* ViceDex: map, codes, found tracking, entry forms, backup. */
{
  'use strict';
  const $ = id => document.getElementById(id);
  const KEY = 'vicedex.v1';

  async function getJson(u) { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); }

  /* Makes an element. Text is always set as text, never as HTML. */
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k in n && k !== 'list') n[k] = v; else n.setAttribute(k, v);
    }
    n.append(...kids.filter(k => k !== null && k !== undefined));
    return n;
  };

  /* ---------- saved data ---------- */
  let state = Store.empty(), builtIn = [], landmarks = [], canStore = true;
  const load = () => { try { state = Store.cleanState(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { state = Store.empty(); } };
  const remember = (k, v) => { try { localStorage.setItem('vicedex.' + k, JSON.stringify(v)); } catch (e) {} };
  const recall = (k, d) => { try { const v = JSON.parse(localStorage.getItem('vicedex.' + k)); return v === null ? d : v; } catch (e) { return d; } };
  function commit(next) {
    state = next;
    try { localStorage.setItem(KEY, JSON.stringify(state)); canStore = true; } catch (e) { canStore = false; }
    renderAll();
    if (!canStore) toast('This browser blocked saving. Export a backup before you close the page.');
  }
  addEventListener('storage', e => { if (e.key === KEY) { load(); renderAll(); } });

  const entries = () => Store.listEntries(builtIn, state);
  const found = id => Store.isFound(state, id);
  const setFound = (id, on) => commit({ ...state, found: { ...state.found, [id]: { on, at: Date.now() } } });

  /* ---------- messages ---------- */
  let toastTimer;
  function toast(msg, undo) {
    const t = $('toast'), b = t.querySelector('button');
    t.querySelector('span').textContent = msg;
    b.hidden = !undo;
    b.onclick = () => { t.hidden = true; undo(); };
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 9000 : 4500);
  }

  /* ---------- map ---------- */
  // At zoom 5, one tile pixel is one metre in the game. Tile 0,0 starts at x -16384, y 16384.
  const crs = L.extend({}, L.CRS.Simple, { transformation: new L.Transformation(1 / 32, 512, -1 / 32, 512) });
  const at = (x, y) => L.latLng(y, x);
  const HOME = L.latLngBounds(at(-10000, -9200), at(3600, 10000));
  const map = L.map('map', { crs, minZoom: -1, maxZoom: 8, zoomSnap: 0.25, zoomControl: false, maxBounds: HOME.pad(0.6), attributionControl: false });
  L.control.attribution({ prefix: false }).addAttribution('Map and landmarks: <a href="https://map.gtadb.org" target="_blank" rel="noopener">gtadb.org</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>)').addTo(map);
  if (matchMedia('(min-width:900px)').matches) L.control.zoom({ position: 'topright' }).addTo(map);
  const view = recall('view', null);
  if (view && Number.isFinite(view.x) && Number.isFinite(view.y) && Number.isFinite(view.z)) map.setView(at(view.x, view.y), view.z);
  else map.fitBounds(HOME);

  // Map images are packed: one JSON file holds a square block of tiles, so the whole app is under 100 files.
  const packs = new Map();
  const packUrl = (z, name) => 'tiles/' + z + '_' + name + '.json';
  function getPack(url) {
    if (!packs.has(url)) packs.set(url, getJson(url).catch(e => { packs.delete(url); throw e; }));
    return packs.get(url);
  }
  const VTiles = L.GridLayer.extend({
    createTile(c, done) {
      const img = el('img', { alt: '' }), set = this.options.index[c.z];
      const name = set && Math.floor(c.x / set.block) + '_' + Math.floor(c.y / set.block);
      if (!set || !set.packs.includes(name)) { setTimeout(done, 0, null, img); return img; } // open sea
      getPack(packUrl(c.z, name)).then(p => {
        const data = p[c.x + '_' + c.y];
        if (!data) return done(null, img);
        img.onload = () => done(null, img); img.onerror = () => done(new Error('tile'), img);
        img.src = 'data:image/webp;base64,' + data;
      }).catch(e => done(e, img));
      return img;
    }
  });

  const CATS = {
    guns: ['Guns', '#c1121f'], money: ['Banks and jewelry', '#2a9d4b'], vehicles: ['Vehicles', '#f07b12'], shops: ['Shops', '#d6218f'],
    food: ['Food and drink', '#a8490b'], stay: ['Hotels', '#6b3fd4'], transport: ['Transport', '#1259c3'], public: ['Public services', '#0a6f8f'],
    leisure: ['Leisure', '#e0457b'], sights: ['Sights', '#8c6d00'], nature: ['Nature', '#1d6b34'], industry: ['Industry', '#4d5563'], homes: ['Homes', '#7d5a94'], other: ['Other places', '#2b1238']
  };
  let layers = recall('layers', ['codes', 'guns', 'money', 'vehicles', 'stay', 'transport', 'sights']);
  if (!Array.isArray(layers)) layers = ['codes'];
  const canvas = L.canvas({ padding: 0.3, tolerance: 8 });
  const lmLayer = L.layerGroup().addTo(map), pinLayer = L.layerGroup().addTo(map);
  let selected = null;

  const SHAPES = {
    safe: '<rect x="3" y="4" width="28" height="25" rx="5" fill="#ffd02e" stroke="#2b1238" stroke-width="2.500"/><circle cx="17" cy="16.500" r="7" fill="#fff" stroke="#2b1238" stroke-width="2.500"/><path d="M17 16.500V11M8 29v3M26 29v3" stroke="#2b1238" stroke-width="2.500" stroke-linecap="round"/>',
    door: '<rect x="7" y="3" width="20" height="28" rx="3" fill="#ff7db6" stroke="#2b1238" stroke-width="2.500"/><circle cx="21.500" cy="18" r="2.200" fill="#2b1238"/>',
    collectible: '<path d="M17 2.500l14 14.500-14 14.500L3 17z" fill="#7ff0d0" stroke="#2b1238" stroke-width="2.500" stroke-linejoin="round"/>',
    other: '<circle cx="17" cy="17" r="13" fill="#fff" stroke="#2b1238" stroke-width="2.500"/><circle cx="17" cy="17" r="4" fill="#2b1238"/>'
  };
  const KIND = { safe: 'Safe', door: 'Door', collectible: 'Collectible', other: 'Other' };

  function drawPins() {
    pinLayer.clearLayers();
    if (!layers.includes('codes')) return;
    // Entries that share one landmark are spread out so that each can be tapped.
    const used = {};
    for (const e of entries()) {
      if (e.x === null) continue;
      const k = e.x + ',' + e.y, n = used[k] = (used[k] || 0) + 1;
      const isF = found(e.id);
      const icon = L.divIcon({
        className: 'pin' + (isF ? ' found' : '') + (selected === e.id ? ' sel' : ''), iconSize: [34, 34], iconAnchor: [17 - (n - 1) * 36, 17],
        html: '<svg viewBox="0 0 34 34" aria-hidden="true">' + SHAPES[e.kind] + '</svg>' + (isF ? '<i class="tick"></i>' : '')
      });
      L.marker(at(e.x, e.y), { icon, title: e.name, alt: KIND[e.kind] + ': ' + e.name, zIndexOffset: selected === e.id ? 9999 : 0 })
        .on('click', () => openEntry(e.id)).addTo(pinLayer);
    }
  }

  function drawLandmarks() {
    lmLayer.clearLayers();
    const z = map.getZoom();
    const sel = selected && landmarks.find(l => l[0] === selected);
    if (z >= 2.5) {
      const b = map.getBounds().pad(0.15), taken = [];
      const show = landmarks.filter(l => layers.includes(l[5]) && l !== sel && b.contains(at(l[3], l[4])));
      for (const l of show) dot(l, z >= 5 && free(l, taken));
    }
    if (sel) dot(sel, true, true);
  }
  function free(l, taken) {
    const p = map.latLngToContainerPoint(at(l[3], l[4])), w = l[1].length * 6.6 + 24;
    if (taken.some(t => Math.abs(t.y - p.y) < 17 && p.x < t.x + t.w && t.x < p.x + w)) return false;
    taken.push({ x: p.x, y: p.y, w });
    return taken.length <= 60;
  }
  function dot(l, label, big) {
    const m = L.circleMarker(at(l[3], l[4]), { renderer: canvas, radius: big ? 11 : 6, weight: 2, color: found(l[0]) ? '#0b7350' : '#fff', fillColor: CATS[l[5]][1], fillOpacity: found(l[0]) ? .45 : 1 });
    if (label) m.bindTooltip(document.createTextNode(l[1]).textContent.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]), { permanent: true, direction: 'right', offset: [8, 0], className: 'maplab' });
    m.on('click', ev => { L.DomEvent.stopPropagation(ev); openLandmark(l[0]); }).addTo(lmLayer);
  }
  map.on('moveend', () => { drawLandmarks(); const c = map.getCenter(); remember('view', { x: c.lng, y: c.lat, z: map.getZoom() }); });
  map.on('click', () => { if (!placing) closeSheet(); });
  // Press and hold (or right-click) to start an entry at that spot.
  map.on('contextmenu', e => { if (placing) return; setPos(e.latlng.lng, e.latlng.lat); saveDraft(); go('add'); });

  function focusOn(x, y) {
    const wide = innerWidth >= 900;
    if (!wide) go('map');
    map.invalidateSize();
    const z = Math.max(map.getZoom(), 5);
    const p = map.project(at(x, y), z).add([0, wide ? 0 : innerHeight * 0.15]);
    map.setView(map.unproject(p, z), z, { animate: false });
  }

  /* ---------- details ---------- */
  const digits = code => el('div', { className: 'digits', role: 'img', ariaLabel: 'Code ' + [...code].join(' ') }, ...[...code].map(c => el('b', { textContent: c })));
  function sheet(...kids) {
    $('sheet').replaceChildren(el('button', { className: 'close', ariaLabel: 'Close', textContent: '×', onclick: closeSheet }), ...kids.filter(Boolean));
    $('sheet').hidden = false;
  }
  function closeSheet() { if (selected === null) return; selected = null; $('sheet').hidden = true; drawPins(); drawLandmarks(); }
  const foundBtn = id => el('button', { className: found(id) ? '' : 'main', textContent: found(id) ? 'Mark as not found' : 'Mark as found', onclick: () => setFound(id, !found(id)) });

  function showSheet() {
    const e = entries().find(x => x.id === selected);
    if (e) {
      const isCode = e.kind === 'safe' || e.kind === 'door';
      sheet(el('h2', { textContent: e.name }), el('p', { className: 'meta', textContent: KIND[e.kind] + (e.area ? ' in ' + e.area : '') }),
        e.code ? digits(e.code) : null,
        isCode && e.code ? el('p', { className: e.tested ? 'good' : 'meta', textContent: e.tested ? 'Tested in the game' : builtIn.some(b => b.id === e.id) ? 'Not tested yet. This code comes from published lists.' : 'Not tested yet.' }) : null,
        e.clue ? el('p', { textContent: e.clue }) : null,
        e.inside ? el('p', { textContent: 'Inside: ' + e.inside }) : null,
        e.x === null ? el('p', { className: 'meta', textContent: 'No map position yet. Tap Edit to add it.' }) : e.approx ? el('p', { className: 'meta', textContent: 'The pin marks the building or area, not the exact spot.' }) : null,
        el('div', { className: 'actions' }, foundBtn(e.id),
          isCode && e.code && !e.tested ? el('button', { textContent: 'Code works', onclick: () => putEntry({ ...e, tested: true }, 'Marked as tested') }) : null,
          el('button', { textContent: 'Edit', onclick: () => startEdit(e) }),
          el('button', { textContent: 'Delete', onclick: () => removeEntry(e) })));
      return true;
    }
    const l = landmarks.find(x => x[0] === selected);
    if (l) {
      sheet(el('h2', { textContent: l[1] }), el('p', { className: 'meta', textContent: CATS[l[5]][0] + (l[2] ? ' in ' + l[2] : '') }),
        el('div', { className: 'actions' }, foundBtn(l[0]),
          el('button', { textContent: 'Add a code here', onclick: () => { resetForm(); $('f-name').value = l[1]; $('f-area').value = l[2].slice(0, 80); setPos(l[3], l[4]); saveDraft(); go('add'); } })));
      return true;
    }
    return false;
  }
  function openEntry(id, move) {
    selected = id;
    const e = entries().find(x => x.id === id);
    if (move && e && e.x !== null) focusOn(e.x, e.y);
    showSheet(); drawPins(); drawLandmarks();
  }
  function openLandmark(id, move) {
    selected = id;
    const l = landmarks.find(x => x[0] === id);
    if (move && l) focusOn(l[3], l[4]);
    showSheet(); drawPins(); drawLandmarks();
  }
  function putEntry(raw, msg) {
    const e = Store.cleanEntry({ ...raw, updated: Date.now() }), before = state;
    commit({ ...state, entries: { ...state.entries, [e.id]: e } });
    if (canStore) toast(msg, () => commit(before));
  }
  function removeEntry(e) {
    const before = state;
    closeSheet();
    commit({ ...state, entries: { ...state.entries, [e.id]: { id: e.id, deleted: true, updated: Date.now() } } });
    if (canStore) toast('Deleted ' + e.name, () => commit(before));
  }

  /* ---------- search and layers ---------- */
  const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function search() {
    const q = fold($('q').value.trim()), box = $('results');
    if (!q) { box.hidden = true; return; }
    const hit = (...s) => s.some(t => fold(t).includes(q));
    const rank = n => fold(n).startsWith(q) ? 0 : fold(n).includes(q) ? 1 : 2;
    const res = [
      ...entries().filter(e => hit(e.name, e.area, e.code, e.clue)).map(e => ({ n: e.name, s: KIND[e.kind] + (e.code ? ' ' + e.code : '') + (e.area ? ', ' + e.area : ''), r: rank(e.name) - .5, go: () => openEntry(e.id, true) })),
      ...landmarks.filter(l => hit(l[1], l[2])).map(l => ({ n: l[1], s: l[2] || CATS[l[5]][0], r: rank(l[1]), go: () => openLandmark(l[0], true) }))
    ].sort((a, b) => a.r - b.r);
    box.replaceChildren(...(res.length ? res.slice(0, 40).map(r => el('li', {}, el('button', { onclick: () => { box.hidden = true; $('q').blur(); r.go(); } }, r.n, el('small', { textContent: r.s }))))
      : [el('li', {}, el('p', { textContent: 'Nothing matches. Try part of a name, an area or a code.' }))]));
    box.hidden = false;
  }
  $('q').addEventListener('input', search);
  $('q').addEventListener('focus', search);
  map.on('mousedown', () => { $('results').hidden = true; });
  $('map').addEventListener('touchstart', () => { $('results').hidden = true; }, { passive: true });

  function drawLayers() {
    const mk = (k, name, color) => el('button', { 'aria-pressed': String(layers.includes(k)), onclick: ev => {
      layers = layers.includes(k) ? layers.filter(x => x !== k) : [...layers, k];
      ev.currentTarget.setAttribute('aria-pressed', String(layers.includes(k)));
      remember('layers', layers); drawPins(); drawLandmarks();
      if (k !== 'codes' && layers.includes(k) && map.getZoom() < 2.5) toast('Zoom in to see ' + name.toLowerCase() + '.');
    } }, color ? Object.assign(el('i'), { style: 'background:' + color }) : '', name);
    $('layers').replaceChildren(mk('codes', 'My codes and pins', '#ffd02e'), ...Object.entries(CATS).map(([k, [n, c]]) => mk(k, n, c)));
  }

  /* ---------- codes list ---------- */
  let filter = 'all';
  const FILTERS = { all: () => true, todo: e => !found(e.id), found: e => found(e.id), untested: e => !e.tested && !!e.code, nopos: e => e.x === null };
  $('codefilter').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    filter = b.dataset.f;
    for (const x of $('codefilter').children) x.setAttribute('aria-pressed', String(x === b));
    drawCodes();
  });
  const region = e => { const p = e.area.split(','); return p[p.length - 1].trim() || 'No area'; };
  function drawCodes() {
    const all = entries(), n = all.filter(e => found(e.id)).length, list = all.filter(FILTERS[filter]);
    $('progress').textContent = n + ' of ' + all.length + ' found';
    $('barfill').style.width = (all.length ? n / all.length * 100 : 0) + '%';
    const groups = {};
    for (const e of list) (groups[region(e)] ||= []).push(e);
    $('codelist').replaceChildren(...(list.length ? Object.keys(groups).sort().flatMap(g => [el('h3', { textContent: g }), ...groups[g].map(e =>
      el('div', { className: 'row' + (found(e.id) ? ' done' : '') },
        el('button', { className: 'open', onclick: () => openEntry(e.id, true) }, el('strong', { textContent: e.name }), e.code ? digits(e.code) : '',
          el('small', { textContent: [KIND[e.kind], e.code ? (e.tested ? 'tested' : 'not tested') : null, e.x === null ? 'no map position' : null].filter(Boolean).join(', ') })),
        el('button', { className: 'tog', 'aria-pressed': String(found(e.id)), ariaLabel: 'Found: ' + e.name, onclick: () => setFound(e.id, !found(e.id)) })))])
      : [el('p', { className: 'empty', textContent: { found: 'Nothing found yet. Tap the tick beside a code when you open it.', todo: 'You have found everything in the list.', untested: 'Every code is tested.', nopos: 'Every entry has a map position.', all: 'No entries yet. Tap Add to save your first code.' }[filter] })]));
  }

  /* ---------- entry form ---------- */
  const form = $('form');
  let editing = null, pos = null, placing = false;
  const kind = () => form.elements.kind.value;
  function setPos(x, y, approx) {
    pos = x === null ? null : { x: Math.round(x), y: Math.round(y), approx: !!approx };
    $('postext').textContent = pos ? 'Set at ' + pos.x + ', ' + pos.y : 'Not set';
    $('pick').textContent = pos ? 'Change on the map' : 'Choose on the map';
    $('clearpos').hidden = !pos;
  }
  function kindUi() {
    const c = kind() === 'safe' || kind() === 'door';
    $('codeopt').hidden = c;
    $('testedlab').textContent = c ? 'I tested this code in the game' : 'I checked this in the game';
  }
  function showErr(id, on) { $('e-' + id).hidden = !on; $('f-' + id).setAttribute('aria-invalid', String(on)); }
  const readForm = () => ({ kind: kind(), name: $('f-name').value, code: $('f-code').value, area: $('f-area').value, clue: $('f-clue').value, inside: $('f-inside').value, tested: $('f-tested').checked });
  function fillForm(d) {
    form.elements.kind.value = Store.KINDS.includes(d.kind) ? d.kind : 'safe';
    for (const k of ['name', 'code', 'area', 'clue', 'inside']) $('f-' + k).value = d[k] || '';
    $('f-tested').checked = !!d.tested;
    kindUi();
  }
  const saveDraft = () => remember('draft', { ...readForm(), editing, pos });
  function heading() {
    $('h-add').textContent = editing ? 'Edit entry' : 'Add an entry';
    $('save').textContent = editing ? 'Save changes' : 'Save entry';
    $('canceledit').textContent = editing ? 'Cancel edit' : 'Clear form';
  }
  function resetForm() { editing = null; fillForm({}); setPos(null); showErr('name', false); showErr('code', false); heading(); remember('draft', null); }
  function startEdit(e) { closeSheet(); resetForm(); editing = e.id; fillForm(e); if (e.x !== null) setPos(e.x, e.y, e.approx); heading(); saveDraft(); go('add'); }
  form.addEventListener('input', ev => {
    kindUi(); saveDraft();
    if (ev.target.id === 'f-name') showErr('name', false);
    if (ev.target.id === 'f-code' || ev.target.name === 'kind') showErr('code', false);
  });
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const d = readForm(), needCode = (d.kind === 'safe' || d.kind === 'door') && !d.code.trim();
    showErr('name', !d.name.trim()); showErr('code', needCode);
    if (!d.name.trim()) return $('f-name').focus();
    if (needCode) return $('f-code').focus();
    const id = editing || Store.newId(), p = pos;
    putEntry({ ...d, id, x: p ? p.x : null, y: p ? p.y : null, approx: p ? p.approx : false }, 'Saved ' + d.name.trim());
    resetForm();
    if (p) openEntry(id, true); else go('codes');
  });
  $('canceledit').addEventListener('click', () => { const was = editing; resetForm(); if (was) go('codes'); });
  $('clearpos').addEventListener('click', () => { setPos(null); saveDraft(); });
  function setPlacing(on) {
    placing = on; $('placer').hidden = !on; document.body.classList.toggle('placing', on);
    map.invalidateSize();
  }
  $('pick').addEventListener('click', () => { closeSheet(); setPlacing(true); if (pos) map.setView(at(pos.x, pos.y), Math.max(map.getZoom(), 5), { animate: false }); });
  $('usespot').addEventListener('click', () => { const c = map.getCenter(); setPos(c.lng, c.lat); setPlacing(false); saveDraft(); $('pick').focus(); });
  $('cancelspot').addEventListener('click', () => { setPlacing(false); $('pick').focus(); });

  /* ---------- export and import ---------- */
  let hostSave = null; // set when the page runs inside Claude, where normal downloads are blocked
  if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { hostSave = d; }).catch(() => {});
  const day = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
  async function saveFile(name, data) {
    if (hostSave) { await hostSave.save({ filename: name, data }); return; }
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = el('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  const backedUp = () => { remember('lastBackup', Date.now()); showBackup(); };
  function showBackup() {
    const t = recall('lastBackup', 0);
    $('lastbackup').textContent = t ? 'Last backup: ' + new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'You have not exported a backup yet.';
  }
  $('exp').addEventListener('click', () => saveFile('vicedex-backup-' + day() + '.json', Store.backup(state)).then(() => { backedUp(); toast('Backup exported'); }, () => toast('The file was not saved. Try Copy backup text.')));
  $('expcopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(Store.backup(state)); backedUp(); toast('Backup text copied'); } catch (e) { toast('The browser blocked copying. Use Export backup.'); }
  });
  $('pub').addEventListener('click', () => saveFile('codes.json', Store.codesFile(builtIn, state)).then(() => toast('codes.json exported'), () => toast('The file was not saved.')));

  let incoming = null;
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : w.endsWith('y') ? '' : 's');
  function readImport(str) {
    $('imperr').hidden = true; $('impready').hidden = true; incoming = null;
    try {
      const r = Store.parseFile(str), es = Object.values(r.state.entries), del = es.filter(e => e.deleted).length, f = Object.values(r.state.found).filter(x => x.on).length;
      incoming = r.state;
      const n = es.length - del;
      $('impsum').textContent = 'This file has ' + n + (n === 1 ? ' entry' : ' entries') + ' and ' + plural(f, 'found mark') + '.' + (del ? ' It also removes ' + del + ' built-in or old ' + (del === 1 ? 'entry.' : 'entries.') : '') + (r.skipped ? ' ' + r.skipped + ' damaged or repeated items will be skipped.' : '') + ' Merge keeps the newest version of each item. Replace removes what you have now.';
      $('impready').hidden = false;
    } catch (e) { $('imperr').textContent = e.message; $('imperr').hidden = false; }
  }
  $('impfile').addEventListener('change', async ev => {
    const f = ev.target.files[0]; ev.target.value = '';
    if (!f) return;
    if (f.size > 5e6) { $('imperr').textContent = 'This file is over 5 MB, so it is not a ViceDex backup.'; $('imperr').hidden = false; return; }
    readImport(await f.text());
  });
  $('impread').addEventListener('click', () => readImport($('imptext').value));
  function applyImport(next, msg) {
    const before = state;
    incoming = null; $('impready').hidden = true; $('imptext').value = '';
    commit(next); if (canStore) toast(msg, () => commit(before));
  }
  $('impmerge').addEventListener('click', () => incoming && applyImport(Store.merge(state, incoming), 'Merged'));
  $('impreplace').addEventListener('click', () => incoming && applyImport(incoming, 'Replaced'));
  $('reset').addEventListener('click', () => { const before = state; closeSheet(); commit(Store.empty()); if (canStore) toast('Your data was deleted', () => commit(before)); });

  /* ---------- offline and install ---------- */
  let tileIndex = {};
  const inFrame = (() => { try { return self !== top; } catch (e) { return true; } })();
  if (inFrame) $('installbox').hidden = true;
  if ('serviceWorker' in navigator && 'caches' in window && !inFrame) {
    navigator.serviceWorker.register('sw.js').then(() => { $('offline').hidden = false; }).catch(() => {});
  }
  $('saveoff').addEventListener('click', async () => {
    const b = $('saveoff'), st = $('offstat'); b.disabled = true;
    try {
      const c = await caches.open('vicedex-tiles-1'), urls = Object.entries(tileIndex).flatMap(([z, s]) => s.packs.map(k => packUrl(z, k)));
      let done = 0, bad = 0;
      const work = async () => { while (urls.length) { const u = urls.pop(); try { if (!await c.match(u)) await c.add(u); } catch (e) { bad++; } done++; st.textContent = 'Saved ' + (done - bad) + ' of ' + (done + urls.length) + ' map parts'; } };
      await Promise.all([1, 2, 3, 4, 5, 6].map(work));
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      st.textContent = bad ? bad + ' map parts failed. Check your connection and tap the button again.' : 'The whole map is saved on this device.';
    } catch (e) { st.textContent = 'The browser blocked saving the map. Leave private browsing, then try again.'; }
    b.disabled = false;
  });
  let prompt = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; $('install').hidden = false; $('insthelp').hidden = true; });
  $('install').addEventListener('click', () => { if (prompt) { prompt.prompt(); prompt = null; $('install').hidden = true; $('insthelp').hidden = false; } });
  addEventListener('appinstalled', () => { $('installbox').hidden = true; });
  if (matchMedia('(display-mode: standalone)').matches) $('installbox').hidden = true;

  /* ---------- views ---------- */
  const VIEWS = ['map', 'codes', 'add', 'data'];
  function showView() {
    const h = location.hash.slice(1), v = VIEWS.includes(h) ? h : 'map';
    if (document.body.dataset.view !== v) $('panel').scrollTop = 0;
    document.body.dataset.view = v;
    if (placing) setPlacing(false);
    if (v !== 'map' && innerWidth < 900) closeSheet();
    for (const a of document.querySelectorAll('nav a')) a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  }
  function go(v) { if (location.hash !== '#' + v) location.hash = v; document.body.dataset.view !== v && showView(); }
  addEventListener('hashchange', showView);
  for (const a of document.querySelectorAll('nav a')) a.addEventListener('click', e => { e.preventDefault(); go(a.hash.slice(1)); if (placing) setPlacing(false); });

  function renderAll() {
    drawCodes(); drawPins(); drawLandmarks();
    if (selected !== null && !showSheet()) closeSheet();
    $('areas').replaceChildren(...[...new Set(entries().map(e => e.area).filter(Boolean))].map(a => el('option', { value: a })));
  }

  /* ---------- start ---------- */
  load(); drawLayers(); showBackup(); showView();
  const draft = recall('draft', null);
  if (draft && typeof draft === 'object') { fillForm(draft); editing = draft.editing || null; if (draft.pos) setPos(draft.pos.x, draft.pos.y, draft.pos.approx); heading(); } else kindUi();
  renderAll();
  Promise.allSettled([
    getJson('tiles/index.json').then(ix => {
      tileIndex = ix;
      new VTiles({ index: tileIndex, tileSize: 1024, minNativeZoom: 0, maxNativeZoom: 5, minZoom: -1, maxZoom: 8, keepBuffer: 1 }).addTo(map);
    }),
    getJson('data/codes.json').then(d => { builtIn = Object.values(Store.cleanState(d).entries); }),
    getJson('data/landmarks.json').then(d => { landmarks = d; })
  ]).then(rs => {
    renderAll();
    if (rs.some(r => r.status === 'rejected')) toast('Part of the map data did not load. Check your connection, then reload.');
  });
}
