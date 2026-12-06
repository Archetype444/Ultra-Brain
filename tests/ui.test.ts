import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { Review } from '../src/ui.ts';
import type UltraBrain from '../src/main.ts';
import { Store } from '../src/store.ts';
import { parse } from '../src/parser.ts';
interface Element { text: string; tag: string; children: Element[] }
interface FakeReview { contentEl: Element; scope: { keys: { key: string; fn: (e: { preventDefault(): void }) => unknown }[] } }
const contents = (el: Element): string => el.text + el.children.map(contents).join('');
async function setup(text = '- Cards :::\n    - First :: Answer one\n    - Second :: Answer two') {
  const store = new Store({ async loadData() { return null; }, async saveData() {} }); await store.load();
  const cards = await store.cards('Note.md', parse(text, store.settings));
  const plugin = { app: {}, store, ready() {} } as unknown as UltraBrain;
  const review = new Review(plugin, cards); review.onOpen(); const host = review as unknown as FakeReview;
  const press = async (key: string) => { host.scope.keys.find(k => k.key === key)!.fn({ preventDefault() {} }); await store.flush(); await setImmediate(); };
  return { store, cards, review, host, press };
}
test('review shortcuts are registered once and rate the current card', async () => {
  const { store, cards, host, press } = await setup(); assert.equal(host.scope.keys.length, 5);
  await press(' '); await press('3'); assert.equal(store.schedule(cards[0]!.id)!.reviews, 1); assert.equal(store.schedule(cards[1]!.id), undefined);
  assert.equal(host.scope.keys.length, 5); await press(' '); await press('3'); assert.equal(store.schedule(cards[1]!.id)!.reviews, 1); assert.equal(host.scope.keys.length, 5);
});
test('rapid double rating does not skip a card or double-save', async () => {
  const { store, cards, host, press } = await setup(); await press(' ');
  const key = host.scope.keys.find(k => k.key === '3')!; key.fn({ preventDefault() {} }); key.fn({ preventDefault() {} }); await store.flush(); await setImmediate();
  assert.equal(store.schedule(cards[0]!.id)!.reviews, 1); assert.equal(store.schedule(cards[1]!.id), undefined); assert.match(contents(host.contentEl), /Second/);
});
test('unrevealed cloze answers are absent from the modal DOM', async () => {
  const { host, press } = await setup('- Cards :::\n    - Capital: {Paris}'); assert(!contents(host.contentEl).includes('Paris')); await press(' '); assert(contents(host.contentEl).includes('Paris'));
});
test('remote image and script strings are inserted as text', async () => {
  const { host, press } = await setup('- Cards :::\n    - <img src="https://example.invalid/a"> :: <script>bad()</script>'); await press(' ');
  const tags = (e: Element): string[] => [e.tag, ...e.children.flatMap(tags)]; assert(!tags(host.contentEl).includes('img')); assert(!tags(host.contentEl).includes('script')); assert.match(contents(host.contentEl), /<script>/);
});
