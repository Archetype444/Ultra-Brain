import type { Card, Data, Rating, Seed, Settings } from './model.ts';
import { defaults, validateData, validateSettings } from './model.ts';
import { hmac, randomHex } from './crypto.ts';
import { fresh, rate } from './scheduler.ts';
export interface IO { loadData(): Promise<unknown>; saveData(value: unknown): Promise<void> }
function validId(id: string): void { if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('Invalid card ID.'); }
export class Store {
  private state!: Data;
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private io: IO) {}
  async load(): Promise<void> {
    const raw = await this.io.loadData();
    this.state = raw == null
      ? { schema: 1, secret: randomHex(32), settings: defaults(), files: {}, schedules: {} }
      : validateData(raw);
  }
  get settings(): Settings { return structuredClone(this.state.settings); }
  snapshot(): Data { return structuredClone(this.state); }
  schedule(id: string) { const s = this.state.schedules[id]; return s ? { ...s } : undefined; }
  private transact<T>(change: (draft: Data) => Promise<T> | T): Promise<T> {
    const result = this.tail.then(async () => {
      const draft = structuredClone(this.state);
      const value = await change(draft);
      validateData(draft);
      await this.io.saveData(draft);
      this.state = draft;
      return value;
    });
    this.tail = result.catch(() => undefined);
    return result;
  }
  flush(): Promise<unknown> { return this.tail; }
  async cards(file: string, seeds: Seed[]): Promise<Card[]> {
    if (!seeds.length) return [];
    const pathKey = await hmac(this.state.secret, 'path:' + file);
    // Only writes an opaque identity, never a note path or card content.
    if (!this.state.files[pathKey]) await this.transact(d => { d.files[pathKey] ??= randomHex(16); });
    const token = this.state.files[pathKey]!;
    return Promise.all(seeds.map(async seed => ({ ...seed, file,
      id: await hmac(this.state.secret, JSON.stringify(['card-v1', token, seed.kind, seed.front, seed.back, seed.variant, seed.occurrence])),
    })));
  }
  async rename(oldPath: string, newPath: string): Promise<void> {
    const oldKey = await hmac(this.state.secret, 'path:' + oldPath);
    const newKey = await hmac(this.state.secret, 'path:' + newPath);
    await this.transact(d => {
      if (d.files[oldKey]) {
        if (d.files[newKey] && d.files[newKey] !== d.files[oldKey]) throw new Error('Conflicting note identities; history was preserved.');
        d.files[newKey] = d.files[oldKey]!; delete d.files[oldKey];
      }
    });
  }
  updateSettings(settings: Settings): Promise<void> { return this.transact(d => { d.settings = validateSettings(settings); }); }
  patchSettings(patch: Partial<Omit<Settings, 'enabled'>> & { enabled?: Partial<Settings['enabled']> }): Promise<void> {
    return this.transact(d => { d.settings = validateSettings({ ...d.settings, ...patch, enabled: { ...d.settings.enabled, ...patch.enabled } }); });
  }
  review(id: string, rating: Rating): Promise<void> {
    if (!/^[a-f0-9]{64}$/.test(id)) return Promise.reject(new Error('Invalid card ID.'));
    return this.transact(d => { if (d.settings.spacedRepetition) d.schedules[id] = rate(d.schedules[id], rating); });
  }
  suspend(id: string, suspended: boolean): Promise<void> {
    validId(id);
    return this.transact(d => { d.schedules[id] = { ...(d.schedules[id] ?? fresh()), suspended }; });
  }
  reset(id: string): Promise<void> { validId(id); return this.transact(d => { delete d.schedules[id]; }); }
  clearHistory(): Promise<void> { return this.transact(d => { d.schedules = {}; }); }
  // No implicit pruning: disabled syntax, deleted files and edited cards retain
  // opaque schedules until the user explicitly clears history.
}
