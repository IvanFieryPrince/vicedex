/* ViceDex: map, codes, found tracking, entry forms, backup. */
{
  'use strict';
  const $ = id => document.getElementById(id);
  const KEY = 'vicedex.v1';

  async function getJson(u) { // Ask GitHub whether data changed. Without this, a new page can get an old data file for 10 minutes.
    const r = await fetch(u, u.startsWith('data/') || u.endsWith('index.json') ? { cache: 'no-cache' } : {}); if (!r.ok) throw new Error(u); return r.json(); }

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
  let state = Store.empty(), builtIn = [], landmarks = [], missions = [], chapters = [], guides = {}, canStore = true;
  const load = () => { try { state = Store.cleanState(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { state = Store.empty(); } };
  const remember = (k, v) => { try { localStorage.setItem('vicedex.' + k, JSON.stringify(v)); } catch (e) {} };
  const recall = (k, d) => { try { const v = JSON.parse(localStorage.getItem('vicedex.' + k)); return v === null ? d : v; } catch (e) { return d; } };
  function commit(next) {
    $('toast').hidden = true; // an old Undo would also undo this change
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
  function toast(msg, undo, label) {
    const t = $('toast'), b = t.querySelector('button');
    t.querySelector('span').textContent = msg;
    b.hidden = !undo; b.textContent = label || 'Undo';
    b.onclick = () => { t.hidden = true; undo(); };
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 9000 : 4500);
  }

  /* ---------- screen ---------- */
  // The side panel needs a landscape window. A phone with "Desktop site" on reports a 980 px page, so sizes are scaled up by K.
  const wideScreen = matchMedia('(min-width:900px) and (min-aspect-ratio:1/1)');
  const phoneAsDesktop = () => matchMedia('(pointer:coarse)').matches && !wideScreen.matches && screen.width < 700 && innerWidth > screen.width * 1.3;
  let K = 1;
  function setScale() { K = phoneAsDesktop() ? Math.round(innerWidth / screen.width * 100) / 100 : 1; document.documentElement.style.setProperty('--k', K); }
  setScale();

  /* ---------- map ---------- */
  // At zoom 5, one tile pixel is one metre in the game. Tile 0,0 starts at x -16384, y 16384.
  const crs = L.extend({}, L.CRS.Simple, { transformation: new L.Transformation(1 / 32, 512, -1 / 32, 512) });
  const at = (x, y) => L.latLng(y, x);
  const HOME = L.latLngBounds(at(-10000, -9200), at(3600, 10000));
  const map = L.map('map', { crs, minZoom: -1, maxZoom: 8, zoomSnap: 0.25, zoomControl: false, maxBounds: HOME.pad(0.6), attributionControl: false });
  L.control.attribution({ prefix: false }).addAttribution('Map and landmarks: <a href="https://map.gtadb.org" target="_blank" rel="noopener">gtadb.org</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>)').addTo(map);
  if (wideScreen.matches) L.control.zoom({ position: 'topright' }).addTo(map);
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
    guns: 'Guns', money: 'Banks and jewelry', vehicles: 'Vehicles', shops: 'Shops', food: 'Food and drink', stay: 'Hotels', transport: 'Transport',
    public: 'Public services', leisure: 'Leisure', sights: 'Sights', nature: 'Nature', industry: 'Industry', homes: 'Homes', other: 'Other places'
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
    const goal = missions.find(m => m.id === selected && m.x !== undefined);
    if (goal) L.marker(at(goal.x, goal.y), { icon: L.divIcon({ className: 'pin', iconSize: [44 * K, 44 * K], iconAnchor: [10 * K, 41 * K], html: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 30V4h20l-5 7 5 7H7" fill="#ff2e88" stroke="#1d0d26" stroke-width="2.600" stroke-linejoin="round" stroke-linecap="round"/></svg>' }), alt: 'Mission: ' + goal.name, title: goal.name, zIndexOffset: 9999 }).addTo(pinLayer);
    if (!layers.includes('codes')) return;
    // Entries that share one landmark are spread out so that each can be tapped.
    const used = {};
    for (const e of entries()) {
      if (e.x === null) continue;
      const k = e.x + ',' + e.y, n = used[k] = (used[k] || 0) + 1;
      const isF = found(e.id);
      const icon = L.divIcon({
        className: 'pin' + (isF ? ' found' : '') + (selected === e.id ? ' sel' : ''), iconSize: [34 * K, 34 * K], iconAnchor: [(17 - (n - 1) * 36) * K, 17 * K],
        html: '<svg viewBox="0 0 34 34" aria-hidden="true">' + SHAPES[e.kind] + '</svg>' + (isF ? '<i class="tick"></i>' : '')
      });
      L.marker(at(e.x, e.y), { icon, title: e.name, alt: KIND[e.kind] + ': ' + e.name, zIndexOffset: selected === e.id ? 9999 : 0 })
        .on('click', () => openEntry(e.id)).addTo(pinLayer);
    }
  }

  /* Each icon is drawn once per state as a small bitmap, then stamped on the canvas. */
  const pics = {}, sprites = new Map();
  const picsReady = Promise.all(Object.keys(CATS).map(k => new Promise(done => {
    const i = new Image(); i.onload = () => { pics[k] = i; done(); }; i.onerror = done;
    i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(Icons.svg(k));
  })));
  function sprite(cat, size, isF) {
    const key = cat + size + isF;
    if (!sprites.has(key) && pics[cat]) {
      const px = Math.ceil(size * Math.max(2, devicePixelRatio || 1)), c = el('canvas', { width: px, height: px }), g = c.getContext('2d');
      g.globalAlpha = isF ? .5 : 1; g.drawImage(pics[cat], 0, 0, px, px); g.globalAlpha = 1;
      if (isF) {
        g.scale(px / 32, px / 32);
        g.beginPath(); g.arc(24, 8, 7, 0, 7); g.fillStyle = '#0b7350'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
        g.beginPath(); g.moveTo(21, 8); g.lineTo(23.5, 10.5); g.lineTo(27.5, 5.5); g.stroke();
      }
      sprites.set(key, c);
    }
    return sprites.get(key);
  }
  const IconMarker = L.CircleMarker.extend({
    _updatePath() {
      const r = this._renderer, o = this.options, pic = sprite(o.cat, o.size, o.isF);
      if (!r._drawing || this._empty() || !pic) return;
      const x = this._point.x, y = this._point.y;
      if (o.big) { r._ctx.beginPath(); r._ctx.arc(x, y, o.size * .72, 0, 7); r._ctx.fillStyle = '#ffffffd9'; r._ctx.fill(); r._ctx.lineWidth = 3; r._ctx.strokeStyle = '#ff2e88'; r._ctx.stroke(); }
      r._ctx.drawImage(pic, x - o.size / 2, y - o.size / 2, o.size, o.size);
    }
  });

  /* Zoomed out, icons that would cover each other are left out until the person zooms in. Rare groups go first. */
  const ORDER = Object.keys(CATS);
  let thinKey = '', thinList = [];
  function visibleLandmarks(z) {
    const key = [z, K, landmarks.length, layers].join();
    if (key === thinKey) return thinList;
    let list = landmarks.filter(l => layers.includes(l[5]));
    if (z < 5) {
      const gap = 21 * K, m = 32 / 2 ** z, grid = new Map(), rank = l => ORDER.indexOf(l[5]);
      list = list.sort((p, q) => rank(p) - rank(q)).filter(l => {
        const x = l[3] / m, y = l[4] / m, gx = Math.floor(x / gap), gy = Math.floor(y / gap);
        for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++)
          for (const o of grid.get((gx + i) + '_' + (gy + j)) || []) if (Math.hypot(o[0] - x, o[1] - y) < gap) return false;
        const g = gx + '_' + gy; grid.has(g) ? grid.get(g).push([x, y]) : grid.set(g, [[x, y]]);
        return true;
      });
    }
    thinKey = key; thinList = list;
    return list;
  }
  function drawLandmarks() {
    lmLayer.clearLayers();
    const z = map.getZoom(), b = map.getBounds(), wide = b.pad(0.15), taken = [];
    const sel = selected && landmarks.find(l => l[0] === selected);
    const list = visibleLandmarks(z);
    for (const l of list) if (l !== sel && wide.contains(at(l[3], l[4]))) dot(l, z >= 5 && free(l, taken));
    if (sel) dot(sel, true, true);
    const inView = l => b.contains(at(l[3], l[4])), n = list.filter(inView).length, all = landmarks.filter(l => layers.includes(l[5]) && inView(l)).length;
    $('more').hidden = n >= all;
    $('more').textContent = 'Showing ' + n + ' of ' + all + ' places. Zoom in for more.';
  }
  function free(l, taken) {
    const p = map.latLngToContainerPoint(at(l[3], l[4])), w = (l[1].length * 6.6 + 34) * K;
    if (taken.some(t => Math.abs(t.y - p.y) < 17 * K && p.x < t.x + t.w && t.x < p.x + w)) return false;
    taken.push({ x: p.x, y: p.y, w });
    return taken.length <= 60;
  }
  function dot(l, label, big) {
    const size = Math.round((big ? 32 : map.getZoom() < 2 ? 22 : 27) * K);
    const m = new IconMarker(at(l[3], l[4]), { renderer: canvas, radius: size * (big ? .8 : .55), weight: 0, cat: l[5], size, isF: found(l[0]), big: !!big });
    if (label) m.bindTooltip(document.createTextNode(l[1]).textContent.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]), { permanent: true, direction: 'right', offset: [size / 2 + 1, 0], className: 'maplab' });
    m.on('click', ev => { L.DomEvent.stopPropagation(ev); openLandmark(l[0]); }).addTo(lmLayer);
  }
  map.on('moveend', () => { drawLandmarks(); const c = map.getCenter(); remember('view', { x: c.lng, y: c.lat, z: map.getZoom() }); });
  map.on('click', () => { if (!placing) closeSheet(); });
  // Press and hold (or right-click) to start an entry at that spot.
  map.on('contextmenu', e => { if (placing) return; setPos(e.latlng.lng, e.latlng.lat); saveDraft(); go('add'); });

  function focusOn(x, y, zoom) {
    const wide = wideScreen.matches;
    if (!wide) go('map');
    map.invalidateSize();
    const z = zoom || Math.max(map.getZoom(), 5);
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
    const m = missions.find(x => x.id === selected);
    if (m) { missionSheet(m); return true; }
    const l = landmarks.find(x => x[0] === selected);
    if (l) {
      sheet(el('h2', { textContent: l[1] }), el('p', { className: 'meta', textContent: CATS[l[5]] + (l[2] ? ' in ' + l[2] : '') }),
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
      ...landmarks.filter(l => hit(l[1], l[2])).map(l => ({ n: l[1], s: l[2] || CATS[l[5]], r: rank(l[1]), go: () => openLandmark(l[0], true) }))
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
    const mk = (k, name, icon) => el('button', { 'aria-pressed': String(layers.includes(k)), onclick: ev => {
      layers = layers.includes(k) ? layers.filter(x => x !== k) : [...layers, k];
      ev.currentTarget.setAttribute('aria-pressed', String(layers.includes(k)));
      remember('layers', layers); drawPins(); drawLandmarks();
    } }, el('span', { className: 'ic', innerHTML: icon }), name);
    $('layers').replaceChildren(mk('codes', 'Codes and pins', '<svg viewBox="0 0 34 34" aria-hidden="true">' + SHAPES.safe + '</svg>'), ...Object.entries(CATS).map(([k, n]) => mk(k, n, Icons.svg(k))));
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

  /* ---------- missions ---------- */
  let hideNames = recall('hideNames', true) !== false, onlyLeft = recall('onlyLeft', false) === true, onlyMiss = false;
  const opened = new Map(), shown = new Set(); // chapters opened or closed by hand, and hidden names the person has revealed
  const ofType = t => missions.filter(m => m.type === t);
  const story = () => ofType('story');
  const nextMission = () => story().find(m => !found(m.id));
  const doneOf = list => list.filter(m => found(m.id)).length;
  function markMany(list, msg) {
    const before = state, marks = { ...state.found }, at = Date.now(), todo = list.filter(m => !found(m.id));
    for (const m of todo) marks[m.id] = { on: true, at };
    commit({ ...state, found: marks });
    if (canStore) toast(msg(todo.length), () => commit(before));
  }
  const count = n => n + (n === 1 ? ' mission' : ' missions') + ' marked as done';
  function tick(m) {
    const on = !found(m.id);
    setFound(m.id, on);
    const earlier = on && m.type === 'story' ? story().filter(s => s.n < m.n && !found(s.id)) : [];
    if (earlier.length && canStore) toast(m.name + ' is done', () => markMany(earlier, count), 'Mark ' + (earlier.length === 1 ? 'the earlier one' : earlier.length + ' earlier ones') + ' too');
  }

  /* Pictures: cut-outs of the app's own map around the mission, drawn when they scroll into view. */
  const tilePics = new Map(), cutouts = new Map();
  function tilePic(z, tx, ty) {
    const set = tileIndex && tileIndex[z], name = set && Math.floor(tx / set.block) + '_' + Math.floor(ty / set.block), key = [z, tx, ty].join('_');
    if (!set || !set.packs.includes(name)) return Promise.resolve(null);
    if (!tilePics.has(key)) tilePics.set(key, getPack(packUrl(z, name)).then(p => {
      const d = p[tx + '_' + ty]; if (!d) return null;
      const i = new Image(); i.src = 'data:image/webp;base64,' + d; return i.decode().then(() => i);
    }).catch(() => { tilePics.delete(key); return null; }));
    return tilePics.get(key);
  }
  async function paint(c) {
    const { x, y, z, metres } = c.cut, k = 2 ** z / 32, w = metres * k, h = w * c.height / c.width, s = c.width / w;
    const left = (x + 16384) * k - w / 2, top = (16384 - y) * k - h / 2, g = c.getContext('2d'), jobs = [];
    for (let tx = Math.floor(left / 1024); tx * 1024 < left + w; tx++) for (let ty = Math.floor(top / 1024); ty * 1024 < top + h; ty++)
      jobs.push(tilePic(z, tx, ty).then(i => i && g.drawImage(i, (tx * 1024 - left) * s, (ty * 1024 - top) * s, 1024 * s, 1024 * s)));
    await Promise.all(jobs);
  }
  const watcher = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting && tileIndex) { watcher.unobserve(e.target); paint(e.target); } }, { rootMargin: '300px' });
  function cutout(key, x, y, z, metres, w, h) {
    if (!cutouts.has(key)) { const c = el('canvas', { width: w, height: h }); c.cut = { x, y, z, metres }; c.setAttribute('aria-hidden', 'true'); cutouts.set(key, c); }
    const c = cutouts.get(key);
    if (tileIndex) { watcher.unobserve(c); watcher.observe(c); }
    return c;
  }

  function showOnMap(m) {
    selected = m.id;
    focusOn(m.x, m.y, m.approx ? 4 : 5.5);
    showSheet(); drawPins(); drawLandmarks();
  }
  const walkthrough = m => el('a', { className: 'ext', target: '_blank', rel: 'noopener', href: 'https://www.google.com/search?q=' + encodeURIComponent('GTA 6 "' + m.name + '" mission walkthrough'), textContent: 'Find a walkthrough' });
  /* Walkthrough: steps to tick off, choices, reward. Ticked steps stay in this browser only. */
  let guideOpen = null, ticks = recall('steps', {}) || {};
  function openGuide(m) {
    guideOpen = m.id; shown.add(m.id);
    goMission(m);
    const g = $('guide-' + m.id); if (g) g.scrollIntoView({ block: 'start' });
  }
  function guideBox(m) {
    const g = guides[m.id], mine = new Set(ticks[m.id] || []);
    const list = el('ol', { className: 'steps' }), end = el('div', { className: 'actions' });
    const draw = () => {
      list.replaceChildren(...g.s.map((t, i) => {
        const now = !mine.has(i) && [...Array(i).keys()].every(j => mine.has(j));
        const b = el('button', { className: mine.has(i) ? 'on' : now ? 'now' : '', 'aria-pressed': String(mine.has(i)), onclick: () => {
          mine.has(i) ? mine.delete(i) : mine.add(i);
          ticks = { ...ticks, [m.id]: [...mine] }; remember('steps', ticks); draw(); list.children[i].firstChild.focus({ preventScroll: true });
        } }, el('span', { className: 'n', textContent: mine.has(i) ? '✓' : String(i + 1) }), el('span', { textContent: t }));
        return el('li', {}, b);
      }));
      const all = mine.size === g.s.length;
      end.replaceChildren(...[all && !found(m.id) ? el('button', { className: 'main', textContent: 'Mark as done', onclick: () => { guideOpen = null; tick(m); } }) : null,
        mine.size ? el('button', { textContent: 'Clear the ticks', onclick: () => { mine.clear(); ticks = { ...ticks }; delete ticks[m.id]; remember('steps', ticks); draw(); } }) : null].filter(Boolean));
    };
    draw();
    return el('section', { className: 'guide', id: 'guide-' + m.id, 'aria-label': 'Walkthrough: ' + m.name },
      el('h6', { textContent: 'Walkthrough' }), el('p', { className: 'meta', textContent: 'Tap a step when you finish it.' }), list,
      g.c ? el('details', { className: 'choice' }, el('summary', { textContent: 'Your choice: ' + g.c.q }), el('dl', {}, ...g.c.o.map(o => el('div', {}, el('dt', { textContent: o[0] }), el('dd', { textContent: o[1] }))))) : '',
      g.r ? el('p', { className: 'reward' }, el('strong', { textContent: 'Reward: ' }), g.r + '.') : '', end,
      g.g || g.u ? el('p', { className: 'meta' }, 'Need more detail? ', el('a', { target: '_blank', rel: 'noopener', href: 'https://www.gtabase.com/gta-6/' + (g.u || 'missions/' + g.g), textContent: g.u === 'random-events/' ? 'Random events list on GTABase' : 'Full guide on GTABase' })) : '',
      el('button', { className: 'link', textContent: 'Close the walkthrough', onclick: () => { guideOpen = null; drawMissions(); const c = $('card-' + m.id); if (c) c.scrollIntoView({ block: 'nearest' }); } }));
  }
  const guideBtn = m => el('button', { className: 'guidebtn', 'aria-expanded': String(guideOpen === m.id), textContent: 'Walkthrough', onclick: () => { if (guideOpen === m.id) { guideOpen = null; drawMissions(); } else openGuide(m); } });
  function missionSheet(m) {
    sheet(el('h2', { textContent: (m.n ? m.n + '. ' : '') + m.name }), el('p', { className: 'meta', textContent: (m.ch ? 'Chapter ' + m.ch : SIDES[m.type].title + ', ' + m.giver) + '. ' + m.place + '.' }),
      m.tip ? el('p', { textContent: m.tip }) : null,
      m.approx ? el('p', { className: 'meta', textContent: 'The flag marks the area, not the exact start.' }) : null,
      el('div', { className: 'actions' }, el('button', { className: found(m.id) ? '' : 'main', textContent: found(m.id) ? 'Mark as not done' : 'Mark as done', onclick: () => tick(m) }),
        guides[m.id] ? el('button', { textContent: 'Walkthrough', onclick: () => openGuide(m) }) : null, el('button', { textContent: 'Back to the list', onclick: () => goMission(m) })));
  }
  function goMission(m) {
    closeSheet(); opened.set(m.ch || SIDES[m.type].key, true);
    if (onlyLeft && found(m.id)) setLeft(false);
    if (onlyMiss) { onlyMiss = false; }
    go('missions'); drawMissions();
    const c = document.getElementById('card-' + m.id);
    if (c) { c.scrollIntoView({ block: 'center' }); c.focus({ preventScroll: true }); }
  }

  const fact = (k, v) => v ? el('div', {}, el('dt', { textContent: k }), el('dd', {}, v)) : null;
  function missionCard(m, hidden, sub) {
    const secret = hidden && !shown.has(m.id), isD = found(m.id), kinds = { step: 'Story task', optional: 'Optional' };
    const title = secret ? (m.n ? 'Mission ' + m.n : (kinds[m.type] || 'Mission')) : m.name;
    const tog = el('button', { className: 'tog', 'aria-pressed': String(isD), ariaLabel: 'Done: ' + title, onclick: () => tick(m) });
    tog.dataset.keep = m.id;
    const head = el('div', { className: 'mhead' }, el('div', {}, m.n && !secret ? el('span', { className: 'num', textContent: String(m.n).padStart(2, '0') }) : '', el(sub ? 'h5' : 'h4', { textContent: title }),
      m.miss ? el('span', { className: 'tag miss', textContent: 'Can be missed' }) : kinds[m.type] && !secret ? el('span', { className: 'tag', textContent: kinds[m.type] }) : ''), tog);
    const onMap = m.place && !secret ? el('button', { className: 'link onmap', onclick: () => showOnMap(m) }, el('span', { innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21c-4-5-6-7.500-6-11a6 6 0 0 1 12 0c0 3.500-2 6-6 11z"/><circle cx="12" cy="10" r="2"/></svg>' }), 'Show on map') : null;
    const pic = m.n ? el('div', { className: 'pic' + (secret ? ' secret' : '') + (m.approx ? ' area' : '') }, secret ? '?' : m.x !== undefined ? cutout(m.id, m.x, m.y, 3, m.approx ? 1500 : 800, 220, 300) : '') : null;
    const c = el('article', { className: 'card' + (isD ? ' done' : '') + (sub ? ' sub' : ''), id: 'card-' + m.id, tabIndex: -1 }, pic,
      el('div', { className: 'mbody' }, head,
        ...(secret ? [el('button', { className: 'link', textContent: 'Show this mission', onclick: () => { shown.add(m.id); drawMissions(); } })] : [
          m.tip ? el('p', { className: 'tip', textContent: m.tip }) : null, m.note ? el('p', { textContent: m.note }) : null,
          m.miss ? el('p', { className: 'warn', textContent: m.miss }) : null, m.warn ? el('p', { className: 'warn', textContent: m.warn }) : null,
          el('dl', {}, ...[fact('Given by', m.by), fact('Play as', m.who), fact('Where', m.place || m.where), fact('When', m.when)].filter(Boolean)),
          m.type === 'step' && !onMap ? null : el('div', { className: 'links' }, ...[onMap, guides[m.id] ? guideBtn(m) : m.type === 'step' ? null : walkthrough(m)].filter(Boolean))].filter(Boolean))), !secret && guideOpen === m.id && guides[m.id] ? guideBox(m) : '');
    return c;
  }
  function setLeft(on) { onlyLeft = on; remember('onlyLeft', on); $('mleft').setAttribute('aria-pressed', String(on)); }
  setLeft(onlyLeft);
  $('mleft').addEventListener('click', () => { setLeft(!onlyLeft); drawMissions(); });
  $('mmiss').addEventListener('click', () => { onlyMiss = !onlyMiss; opened.clear(); drawMissions(); });
  $('spoil').checked = hideNames;
  $('spoil').addEventListener('change', ev => { hideNames = ev.target.checked; shown.clear(); remember('hideNames', hideNames); guideOpen = null; drawMissions(); });
  $('mnext').addEventListener('click', () => { const m = nextMission(); if (m) goMission(m); });

  const BANNERS = { 1: [-2700, -5900], 2: [-6350, 3900], 3: [-700, 900], 4: [1500, 500], 5: [-900, -1900] };
  /* Lists that are not part of the story chapters. */
  const SIDES = {
    stranger: { key: 'st', title: 'Strangers and Freaks', over: ' side missions, in any order', at: [-5200, -2900], intro: 'Follow each person from top to bottom.' },
    animal: { key: 'an', title: 'Unique animals', over: ' animals to hunt', at: [-3600, 7000], intro: 'Play as Jason. Animals with a clue appear only after Bret sends it. They hide in the rain, so sleep to change the weather. One shot with the right rifle gives the best price.' },
    animalev: { key: 'wild', title: 'Animal encounters', over: ' animals to meet', at: [-6100, 3900], intro: 'These appear by chance. If one is not there, leave the area and come back later.' },
    event: { key: 'ev', title: 'Stranger encounters', over: ' people to meet', at: [1500, 700], intro: 'These appear by chance. If one is not there, leave the area and come back later.' }
  };
  const pass = m => (!onlyLeft || !found(m.id)) && (!onlyMiss || !!m.miss);
  function chapter(key, over, title, all, isOpen, cut, body) {
    const open = opened.has(key) ? opened.get(key) : isOpen, main = all.filter(m => m.type === 'story');
    const d = el('details', { className: 'chapter', id: 'ch-' + key, open }, el('summary', {}, cut || '', el('div', { className: 'bantext' }, el('span', { textContent: over }), el('h3', { textContent: title }))));
    d.querySelector('summary').addEventListener('click', () => { opened.set(key, !d.open); if (!d.open) setTimeout(drawMissions); });
    // Only an open chapter gets its cards, so the page stays light.
    if (open) {
      const left = (main.length ? main : all).filter(m => !found(m.id));
      d.append(el('div', { className: 'chbar' }, el('span', { textContent: main.length ? 'Story ' + doneOf(main) + ' of ' + main.length : doneOf(all) + ' of ' + all.length + ' done' }),
        main.length && left.length ? el('button', { textContent: 'Mark chapter as done', onclick: () => markMany(main, count) }) : ''), ...body());
    }
    return d;
  }
  function drawMissions() {
    const s = story(), next = nextMission(), now = next ? next.ch : chapters.length, n = doneOf(s);
    $('mprogress').textContent = 'Story ' + n + ' / ' + s.length;
    $('mbar').style.width = (s.length ? n / s.length * 100 : 0) + '%';
    $('mnext').hidden = !next;
    $('mnext').textContent = next ? 'Next: ' + next.n + '. ' + next.name : '';
    $('mhint').hidden = n > 0;
    $('mmiss').setAttribute('aria-pressed', String(onlyMiss));
    const cell = l => l.length ? doneOf(l) + '/' + l.length : '–';
    const jump = key => ev => { ev.preventDefault(); opened.set(key, true); drawMissions(); $('ch-' + key) && $('ch-' + key).scrollIntoView({ block: 'start' }); };
    $('mtable').replaceChildren(el('thead', {}, el('tr', {}, ...['Chapter', 'Story', 'Optional', 'Can be missed'].map(t => el('th', { scope: 'col', textContent: t })))),
      el('tbody', {}, ...chapters.map((name, i) => {
        const c = i + 1, mine = missions.filter(m => m.ch === c);
        return el('tr', {}, el('th', { scope: 'row' }, el('a', { href: '#missions', onclick: jump(c), textContent: 'Chapter ' + c })), ...[mine.filter(m => m.type === 'story'), mine.filter(m => m.type === 'optional' && !m.miss), mine.filter(m => m.miss)].map(l => el('td', { textContent: cell(l) })));
      }), ...Object.entries(SIDES).map(([type, x]) => el('tr', {}, el('th', { scope: 'row' }, el('a', { href: '#missions', onclick: jump(x.key), textContent: x.title })), el('td', { colSpan: 3, textContent: doneOf(ofType(type)) + ' of ' + ofType(type).length })))));

    const focus = document.activeElement && document.activeElement.dataset.keep;
    const groups = chapters.map((name, i) => {
      const c = i + 1, hidden = hideNames && c > now, all = missions.filter(m => m.ch === c);
      if (!all.some(pass)) return null;
      return chapter(c, 'Chapter ' + c + ' · ' + all.filter(m => m.type === 'story').length + ' story missions', hidden ? 'Name hidden' : name, all, onlyMiss || c === now, cutout('b' + c, ...BANNERS[c], 3, 2600, 900, 300), () => {
        const out = [];
        for (const m of all.filter(m => !m.under)) {
          const kids = all.filter(k => k.under === m.id && pass(k));
          if (pass(m)) out.push(missionCard(m, hidden));
          if (kids.length) out.push(el('div', { className: 'kids' }, el('p', { textContent: pass(m) ? 'Opens around this mission' : 'Opens around ' + (hidden ? 'mission ' + m.n : m.name) }), ...kids.map(k => missionCard(k, hidden, true))));
        }
        return out;
      });
    }).filter(Boolean);
    for (const [type, x] of Object.entries(SIDES)) {
      const all = ofType(type);
      if (all.some(pass)) groups.push(chapter(x.key, all.length + x.over, x.title, all, onlyMiss, cutout('b' + x.key, ...x.at, 3, 2600, 900, 300), () => [el('p', { className: 'intro', textContent: x.intro }),
        ...[...new Set(all.filter(pass).map(m => m.giver))].map(g => { const q = all.filter(m => m.giver === g && pass(m)); return el('div', { className: 'giver' }, el('h4', { textContent: g }), q[0].star ? el('p', { textContent: 'Guides say this one counts for the Strangers and Freaks trophy.' }) : '', ...q.map(m => missionCard(m, false, true))); })]));
    }
    $('missionlist').replaceChildren(...(groups.length ? groups : [el('p', { className: 'empty', textContent: 'Everything here is done.' })]));
    if (focus) { const b = document.querySelector('[data-keep="' + focus + '"]'); if (b) b.focus({ preventScroll: true }); }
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
  const VIEWS = ['map', 'codes', 'missions', 'add', 'data'];
  const scrolls = {}; // the mission list keeps its place
  function showView() {
    const h = location.hash.slice(1), v = VIEWS.includes(h) ? h : 'map';
    const was = document.body.dataset.view;
    if (was !== v) scrolls[was] = $('panel').scrollTop;
    document.body.dataset.view = v;
    if (was !== v) $('panel').scrollTop = v === 'missions' ? scrolls[v] || 0 : 0;
    if (placing) setPlacing(false);
    if (v !== 'map' && !wideScreen.matches) closeSheet();
    for (const a of document.querySelectorAll('nav a')) a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  }
  function go(v) { if (location.hash !== '#' + v) location.hash = v; document.body.dataset.view !== v && showView(); }
  addEventListener('hashchange', showView);
  for (const a of document.querySelectorAll('nav a')) a.addEventListener('click', e => { e.preventDefault(); go(a.hash.slice(1)); if (placing) setPlacing(false); });

  addEventListener('resize', () => { const was = K; setScale(); if (K !== was) { map.invalidateSize(); drawPins(); drawLandmarks(); } });

  function renderAll() {
    drawCodes(); drawMissions(); drawPins(); drawLandmarks();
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
    getJson('data/landmarks.json').then(d => { landmarks = d; }),
    getJson('data/missions.json').then(d => { missions = d.missions; chapters = d.chapters; }),
    getJson('data/guides.json').then(d => { guides = d; }),
    picsReady
  ]).then(rs => {
    renderAll();
    if (rs.some(r => r.status === 'rejected')) toast('Part of the data did not load. Check your connection, then reload.');
  });
}
