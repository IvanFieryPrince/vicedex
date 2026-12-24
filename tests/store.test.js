// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../js/store.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const entry = (o = {}) => ({ id: 'a', kind: 'safe', name: 'Test', area: 'X', code: '0072', x: 1, y: 2, updated: 100, ...o });

test('the shipped codes file is valid and complete', () => {
  const p = S.parseFile(read('data/codes.json'));
  assert.equal(p.skipped, 0);
  assert.equal(new Set(JSON.parse(read('data/codes.json')).entries.map(e => e.id)).size, Object.keys(p.state.entries).length);
  for (const e of Object.values(p.state.entries)) assert.match(e.code, /^\d{4,6}$/);
});
test('codes keep their leading zeros', () => assert.equal(S.cleanEntry(entry()).code, '0072'));
test('bad entries are rejected or repaired', () => {
  assert.equal(S.cleanEntry(entry({ name: '  ' })), null);
  assert.equal(S.cleanEntry(entry({ id: '__proto__' })), null);
  assert.equal(S.cleanEntry(entry({ x: 999999 })).x, null);
  assert.equal(S.cleanEntry(entry({ kind: 'zzz' })).kind, 'other');
  assert.ok(S.cleanEntry(entry({ updated: Date.now() * 2 })).updated <= Date.now());
});
test('a backup survives export and import unchanged', () => {
  const s = S.cleanState({ entries: [entry(), { id: 'b', deleted: true, updated: 5 }], found: { a: { on: true, at: 9 } } });
  assert.deepEqual(S.parseFile(S.backup(s)).state, s);
});
test('merge keeps the newest version of each item', () => {
  const a = S.cleanState({ entries: [entry({ code: '1', updated: 10 })], found: { a: { on: true, at: 10 } } });
  const b = S.cleanState({ entries: [entry({ code: '2', updated: 20 })], found: { a: { on: false, at: 5 } } });
  assert.equal(S.merge(a, b).entries.a.code, '2');
  assert.equal(S.merge(b, a).entries.a.code, '2');
  assert.equal(S.isFound(S.merge(a, b), 'a'), true);
});
test('edits replace built-in entries and deletions hide them', () => {
  const built = [entry(), entry({ id: 'b', name: 'B' })];
  const s = S.cleanState({ entries: [entry({ code: '9' }), { id: 'b', deleted: true, updated: 1 }] });
  const l = S.listEntries(built, s);
  assert.deepEqual(l.map(e => e.code), ['9']);
});
test('the public codes file holds no found marks', () => {
  const f = S.codesFile([entry()], S.cleanState({ found: { a: { on: true, at: 1 } } }));
  assert.equal(JSON.parse(f).found, undefined);
  assert.equal(JSON.parse(f).entries.length, 1);
});
test('foreign files are refused with a clear message', () => {
  assert.throws(() => S.parseFile('nope'), /not valid JSON/);
  assert.throws(() => S.parseFile('{"a":1}'), /not a ViceDex file/);
  assert.throws(() => S.parseFile('{"format":"vicedex-backup","version":2}'), /newer version/);
});
test('the missions file is complete and its ids can be saved', () => {
  const { missions, chapters } = JSON.parse(read('data/missions.json'));
  const story = missions.filter(m => m.type === 'story');
  assert.equal(chapters.length, 5);
  assert.deepEqual(story.map(m => m.n), Array.from({ length: 91 }, (_, i) => i + 1));
  assert.equal(new Set(missions.map(m => m.id)).size, missions.length);
  const found = Object.fromEntries(missions.map(m => [m.id, { on: true, at: 1 }]));
  assert.deepEqual(S.cleanState({ found }).found, found);
  const taken = new Set([...JSON.parse(read('data/landmarks.json')).map(l => l[0]), ...JSON.parse(read('data/codes.json')).entries.map(e => e.id)]);
  assert.ok(missions.every(m => !taken.has(m.id)));
});
test('every mission says where it is', () => {
  for (const m of JSON.parse(read('data/missions.json')).missions) assert.ok((Number.isFinite(m.x) && Number.isFinite(m.y) && m.place) || m.where, m.name);
});
test('every story mission has a walkthrough', () => {
  const g = JSON.parse(read('data/guides.json')), { missions } = JSON.parse(read('data/missions.json')), ids = new Set(missions.map(m => m.id));
  for (const m of missions.filter(m => m.type === 'story')) assert.ok(g[m.id] && g[m.id].s.length > 1, m.name);
  for (const [id, v] of Object.entries(g)) { assert.ok(ids.has(id), id); assert.ok(v.s.every(t => t && !/ [=|] /.test(t)), id); if (v.c) assert.ok(v.c.o.length > 1 && v.c.o.every(o => o.length === 2), id); }
});
