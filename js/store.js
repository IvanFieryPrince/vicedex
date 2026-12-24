/* Data rules for ViceDex. No page code here, so tests/ can run it in Node. */
(function (root) {
  'use strict';

  const KINDS = ['safe', 'door', 'collectible', 'other'];
  const LIMIT = 16384;           // the map is 32,768 m wide, centred on 0,0
  const MAX_ENTRIES = 5000;

  const text = (v, max) => (typeof v === 'string' || typeof v === 'number') ? String(v).trim().slice(0, max) : '';
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const okId = id => typeof id === 'string' && /^[\w-]{1,60}$/.test(id) && id !== '__proto__';
  // A date in the future would win every merge, so it is cut back to now.
  const stamp = v => Number.isFinite(v) && v > 0 ? Math.min(v, Date.now()) : 0;

  const empty = () => ({ entries: {}, found: {} });
  const newId = () => 'u-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

  /* Returns a safe copy of one entry, or null if it cannot be used. */
  function cleanEntry(raw) {
    if (!isObj(raw) || !okId(raw.id)) return null;
    if (raw.deleted === true) return { id: raw.id, deleted: true, updated: stamp(raw.updated) };
    const name = text(raw.name, 80);
    if (!name) return null;
    const placed = Number.isFinite(raw.x) && Number.isFinite(raw.y) && Math.abs(raw.x) <= LIMIT && Math.abs(raw.y) <= LIMIT;
    return {
      id: raw.id,
      kind: KINDS.includes(raw.kind) ? raw.kind : 'other',
      name,
      area: text(raw.area, 80),
      code: text(raw.code, 24),
      x: placed ? Math.round(raw.x) : null,
      y: placed ? Math.round(raw.y) : null,
      approx: placed && raw.approx === true,
      clue: text(raw.clue, 500),
      inside: text(raw.inside, 300),
      tested: raw.tested === true,
      updated: stamp(raw.updated)
    };
  }

  function cleanState(raw) {
    const s = empty();
    if (!isObj(raw)) return s;
    const list = Array.isArray(raw.entries) ? raw.entries : isObj(raw.entries) ? Object.values(raw.entries) : [];
    for (const r of list.slice(0, MAX_ENTRIES)) { const e = cleanEntry(r); if (e) s.entries[e.id] = e; }
    if (isObj(raw.found)) for (const [id, f] of Object.entries(raw.found)) {
      if (okId(id) && isObj(f)) s.found[id] = { on: f.on === true, at: stamp(f.at) };
    }
    return s;
  }

  /* Reads a backup or a shared codes file. Throws an Error with a message for the person. */
  function parseFile(str) {
    let raw;
    try { raw = JSON.parse(str); } catch (e) { throw new Error('This is not valid JSON. Choose a file that ViceDex exported.'); }
    if (!isObj(raw) || !['vicedex-backup', 'vicedex-codes'].includes(raw.format)) throw new Error('This is not a ViceDex file. Choose a file that ViceDex exported.');
    if (raw.version !== 1) throw new Error('This file was made by a newer version of ViceDex. Reload the app, then import again.');
    const total = Array.isArray(raw.entries) ? raw.entries.length : isObj(raw.entries) ? Object.keys(raw.entries).length : 0;
    const state = cleanState(raw);
    return { type: raw.format, state, skipped: total - Object.keys(state.entries).length };
  }

  /* The newest version of each entry and each found mark wins. */
  function merge(mine, theirs) {
    const out = { entries: { ...mine.entries }, found: { ...mine.found } };
    for (const [id, e] of Object.entries(theirs.entries)) if (!out.entries[id] || e.updated > out.entries[id].updated) out.entries[id] = e;
    for (const [id, f] of Object.entries(theirs.found)) if (!out.found[id] || f.at > out.found[id].at) out.found[id] = f;
    return out;
  }

  /* Built-in entries, with the person's own edits, additions and deletions on top. */
  function listEntries(builtIn, state) {
    const all = {};
    for (const e of builtIn) all[e.id] = e;
    Object.assign(all, state.entries);
    return Object.values(all).filter(e => !e.deleted)
      .sort((a, b) => a.area.localeCompare(b.area) || a.name.localeCompare(b.name));
  }

  const isFound = (state, id) => !!(state.found[id] && state.found[id].on);

  function backup(state) {
    return JSON.stringify({ format: 'vicedex-backup', version: 1, exported: new Date().toISOString(), entries: state.entries, found: state.found }, null, 1);
  }

  /* data/codes.json for the public site: every entry, no personal found marks. */
  function codesFile(builtIn, state) {
    const rows = listEntries(builtIn, state).map(e => JSON.stringify(e)).join(',\n');
    return '{\n"format": "vicedex-codes",\n"version": 1,\n"entries": [\n' + rows + '\n]\n}\n';
  }

  const api = { KINDS, LIMIT, empty, newId, cleanEntry, cleanState, parseFile, merge, listEntries, isFound, backup, codesFile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Store = api;
})(typeof self !== 'undefined' ? self : this);
