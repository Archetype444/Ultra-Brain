import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, inScope, validateData, validateSettings } from '../src/model.ts';
import { parse } from '../src/parser.ts';
import { Store } from '../src/store.ts';
import { fresh, rate } from '../src/scheduler.ts';
const wrap = (line: string) => '- Study :::\n' + line;
function memory(raw: unknown = null) {
  const saved: unknown[] = []; let fail = false;
  const store = new Store({ async loadData() { return raw; }, async saveData(value) { if (fail) throw new Error('disk failure'); saved.push(structuredClone(value)); } });
  return { store, saved, failure(v: boolean) { fail = v; } };
}
test('all six card syntaxes, backward direction and two bidirectional cards', () => {
  const cards = parse(wrap('    - Q :: A\n    - F >> B\n    - A << Q\n    - uno <> one\n    - The {sky} is blue\n    - Planets ;;\n        - Mercury\n        - Venus'), defaults());
  assert.equal(cards.length, 7); assert.equal(cards[2]!.front, 'Q'); assert.equal(cards[6]!.back, 'Mercury\nVenus');
});
test('only direct child bullets inside an actual bullet block count', () => {
  assert.equal(parse('Q :: A\nPlain :::\n    - Q :: A', defaults()).length, 0);
  assert.equal(parse(wrap('    - Q :: A\n        - Nested :: ignored\n    Unbulleted :: ignored'), defaults()).length, 1);
});
test('code fences, inline code, math and escaped delimiters do not make cards', () => {
  assert.equal(parse('````\n- Study :::\n    - Q :: A\n```\n    - Still :: code\n````', defaults()).length, 0);
  assert.equal(parse(wrap('    - `Q :: A`\n    - $x::{y}$\n    - Q \\:: A'), defaults()).length, 0);
});
test('deck tags do not disable code/math protections', () => {
  assert.equal(parse(wrap('    - `Q :: A` #deck/Math\n    - $x^{2}$ #deck/Math'), defaults()).length, 0);
});
test('deck precedence and Unicode deck names', () => {
  const c = parse('#deck/DefaultNote\n- Study ::: #deck/Español\n    - Q :: A\n    - X :: Y #deck/Custom/Nested', defaults());
  assert.equal(c[0]!.deck, 'Español'); assert.equal(c[1]!.deck, 'Custom/Nested');
});
test('cloze groups produce separate cards and correct spans', () => {
  const c = parse(wrap('    - {1|Paris} in {1|France}; {2|Berlin} in Germany.'), defaults());
  assert.equal(c.length, 2); assert.equal(c[0]!.back, 'Paris, France'); assert.equal(c[0]!.cloze!.length, 2);
});
test('HTML and remote images remain literal card strings', () => {
  const c = parse(wrap('    - <img src="https://example.invalid/a"> :: <script>bad()</script>'), defaults());
  assert.match(c[0]!.front, /^<img/); assert.match(c[0]!.back, /<script>/);
});
test('parsing is pure and note-size bounded', () => {
  const s = defaults(), before = JSON.stringify(s); parse(wrap('    - Q :: A'), s); assert.equal(JSON.stringify(s), before);
  assert.throws(() => parse('x'.repeat(2 * 1024 * 1024 + 1), s), /2 MiB/);
});
test('identical card occurrences are distinguished', () => {
  const c = parse(wrap('    - Q :: A\n    - Q :: A'), defaults()); assert.deepEqual(c.map(x => x.occurrence), [0, 1]);
});
test('saved data contains no card text or note filenames', async () => {
  const { store, saved } = memory(); await store.load();
  const [card] = await store.cards('Confidential-secret-name.md', parse(wrap('    - Secret question :: private-answer-token'), store.settings));
  await store.review(card!.id, 'good'); const serialized = JSON.stringify(saved.at(-1));
  for (const secret of ['Confidential', 'secret-name', 'Secret question', 'private-answer-token']) assert(!serialized.includes(secret));
  assert.match(card!.id, /^[a-f0-9]{64}$/); assert.equal(store.schedule(card!.id)!.reviews, 1);
});
test('inline and modal paths yield the same identity', async () => {
  const { store } = memory(); await store.load(); const seeds = parse(wrap('    - Q :: A'), store.settings);
  const a = await store.cards('Note.md', seeds), b = await store.cards('Note.md', seeds); assert.equal(a[0]!.id, b[0]!.id);
});
test('different notes and duplicate occurrences never share schedules', async () => {
  const { store } = memory(); await store.load(); const seeds = parse(wrap('    - Q :: A\n    - Q :: A'), store.settings);
  const a = await store.cards('A.md', seeds), b = await store.cards('B.md', seeds);
  assert.equal(new Set([...a, ...b].map(c => c.id)).size, 4);
});
test('the original Aa/B@ hash collision is eliminated', async () => {
  const { store } = memory(); await store.load(); const c = await store.cards('Collision.md', parse(wrap('    - Aa :: answer\n    - B@ :: answer'), store.settings));
  assert.notEqual(c[0]!.id, c[1]!.id); await store.suspend(c[0]!.id, true); assert.equal(store.schedule(c[1]!.id), undefined);
});
test('renaming a note preserves identity and history', async () => {
  const { store } = memory(); await store.load(); const seeds = parse(wrap('    - Q :: A'), store.settings);
  const [a] = await store.cards('Before.md', seeds); await store.review(a!.id, 'good'); await store.rename('Before.md', 'After.md');
  const [b] = await store.cards('After.md', seeds); assert.equal(a!.id, b!.id); assert.equal(store.schedule(b!.id)!.reviews, 1);
});
test('disabling syntax and editing cards retains existing history', async () => {
  const { store } = memory(); await store.load(); const [a] = await store.cards('Note.md', parse(wrap('    - Q :: A'), store.settings));
  await store.review(a!.id, 'good'); await store.patchSettings({ enabled: { basic: false } });
  await store.cards('Note.md', parse(wrap('    - Q :: A'), store.settings)); assert.equal(store.schedule(a!.id)!.reviews, 1);
  await store.patchSettings({ enabled: { basic: true } }); await store.cards('Note.md', parse(wrap('    - Edited question :: A'), store.settings)); assert.equal(store.schedule(a!.id)!.reviews, 1);
});
test('no identity or saved data is created for notes without cards', async () => {
  const { store, saved } = memory(); await store.load(); await store.cards('Private.md', []); assert.equal(saved.length, 0);
});
test('SR disabled does not create or update schedules', async () => {
  const { store } = memory(); await store.load(); await store.patchSettings({ spacedRepetition: false }); await store.review('a'.repeat(64), 'good'); assert.equal(Object.keys(store.snapshot().schedules).length, 0);
});
test('concurrent saves are serialized and do not lose reviews or setting changes', async () => {
  const { store } = memory(); await store.load(); const id = 'a'.repeat(64);
  await Promise.all([store.review(id, 'good'), store.review(id, 'good'), store.patchSettings({ deckPrefix: 'cards' }), store.patchSettings({ newPerSession: 42 })]);
  assert.equal(store.schedule(id)!.reviews, 2); assert.equal(store.settings.deckPrefix, 'cards'); assert.equal(store.settings.newPerSession, 42);
});
test('failed save leaves memory unchanged and future operations recover', async () => {
  const m = memory(); await m.store.load(); const before = m.store.snapshot(); m.failure(true);
  await assert.rejects(m.store.review('b'.repeat(64), 'good'), /disk failure/); assert.deepEqual(m.store.snapshot(), before);
  m.failure(false); await m.store.review('b'.repeat(64), 'good'); assert.equal(m.store.schedule('b'.repeat(64))!.reviews, 1);
});
test('invalid or plaintext legacy data is rejected rather than overwritten', async () => {
  const m = memory({ settings: {}, cards: { secret: { text: 'private' } } }); await assert.rejects(m.store.load()); assert.equal(m.saved.length, 0);
  const n = memory(); await n.store.load(); const data = n.store.snapshot(); (data as unknown as Record<string, unknown>).unexpected = 'private'; assert.throws(() => validateData(data));
});
test('snapshots and settings cannot mutate internal state', async () => {
  const { store } = memory(); await store.load(); store.settings.deckPrefix = 'changed'; store.snapshot().files['a'.repeat(64)] = 'b'.repeat(32); assert.equal(store.settings.deckPrefix, 'deck'); assert.equal(Object.keys(store.snapshot().files).length, 0);
});
for (const bad of ['../Private', '/tmp', 'A/../B', 'A\\B', 'A//B']) test('reject unsafe included folder: ' + bad, () => {
  assert.throws(() => validateSettings({ ...defaults(), includedFolders: [bad] }));
});
test('folder scope uses component boundaries', () => {
  const s = { ...defaults(), includedFolders: ['Study'] }; assert(inScope('Study/A.md', s)); assert(!inScope('StudyPrivate/A.md', s)); assert(!inScope('Private.md', s));
});
test('scheduler has finite bounded intervals and suspended cards cannot be rated', () => {
  for (const r of ['again', 'hard', 'good', 'easy'] as const) { const s = rate(undefined, r, 123456); assert(s.due > 123456); assert(Number.isFinite(s.due)); }
  assert.throws(() => rate({ ...fresh(), suspended: true }, 'good'));
  let s = fresh(); for (let i = 0; i < 500; i++) s = rate(s, 'easy'); assert(s.interval <= 36500); assert(s.ease <= 5);
});
test('clear history is explicit and retains note identity/settings', async () => {
  const { store } = memory(); await store.load(); await store.cards('Note.md', parse(wrap('    - Q :: A'), store.settings)); await store.review('c'.repeat(64), 'good');
  const files = store.snapshot().files; await store.clearHistory(); assert.deepEqual(store.snapshot().files, files); assert.equal(Object.keys(store.snapshot().schedules).length, 0);
});
test('suspension and resets reject non-card object keys', async () => {
  const { store } = memory(); await store.load();
  for (const id of ['__proto__', 'constructor', 'not-a-card']) { assert.throws(() => store.suspend(id, true)); assert.throws(() => store.reset(id)); }
  assert.equal(Object.keys(store.snapshot().schedules).length, 0);
});
