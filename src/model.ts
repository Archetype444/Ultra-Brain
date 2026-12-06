export const ID = 'ultra-brain';
export const REPOSITORY = 'Archetype444/Ultra-Brain';
export const RELEASES_URL = `https://github.com/${REPOSITORY}/releases`;
export const KINDS = ['basic', 'forward', 'backward', 'bidirectional', 'cloze', 'multiline'] as const;
export type Kind = typeof KINDS[number];
export type Rating = 'again' | 'hard' | 'good' | 'easy';
export interface Settings {
  spacedRepetition: boolean;
  newPerSession: number;
  deckPrefix: string;
  includedFolders: string[];
  enabled: Record<Kind, boolean>;
}
export const defaults = (): Settings => ({
  spacedRepetition: true, newPerSession: 20, deckPrefix: 'deck', includedFolders: [],
  enabled: Object.fromEntries(KINDS.map(k => [k, true])) as Record<Kind, boolean>,
});
export interface HiddenSpan { line: number; start: number; end: number }
export interface Seed {
  kind: Kind; front: string; back: string; deck: string;
  line: number; endLine: number; occurrence: number; variant: string;
  cloze?: [number, number][];
  hidden: HiddenSpan[];
}
export interface Card extends Seed { id: string; file: string }
export interface Schedule {
  due: number; interval: number; ease: number; reviews: number;
  lapses: number; lastReviewed: number; suspended: boolean;
}
export interface Data {
  schema: 1; secret: string; settings: Settings;
  files: Record<string, string>; schedules: Record<string, Schedule>;
}
export function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
export function exact(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
}
export function validFolder(value: string): boolean {
  return value.length > 0 && value.length <= 512 && !/[\\\x00-\x1f]/.test(value)
    && !value.startsWith('/') && value.split('/').every(s => !!s && s !== '.' && s !== '..');
}
export function validateSettings(value: unknown): Settings {
  if (!object(value) || !exact(value, ['spacedRepetition', 'newPerSession', 'deckPrefix', 'includedFolders', 'enabled'])
    || typeof value.spacedRepetition !== 'boolean'
    || !Number.isInteger(value.newPerSession) || (value.newPerSession as number) < 0 || (value.newPerSession as number) > 1000
    || typeof value.deckPrefix !== 'string' || !/^[a-zA-Z0-9_-]{1,32}$/.test(value.deckPrefix)
    || !Array.isArray(value.includedFolders) || value.includedFolders.length > 50
    || !value.includedFolders.every(f => typeof f === 'string' && validFolder(f))
    || !object(value.enabled) || !exact(value.enabled, KINDS)
    || !KINDS.every(k => typeof (value.enabled as Record<string, unknown>)[k] === 'boolean')) {
    throw new Error('Invalid settings. Your saved data has not been replaced.');
  }
  return structuredClone(value) as unknown as Settings;
}
export function validateData(value: unknown): Data {
  if (!object(value) || !exact(value, ['schema', 'secret', 'settings', 'files', 'schedules'])
    || value.schema !== 1 || typeof value.secret !== 'string' || !/^[a-f0-9]{64}$/.test(value.secret)
    || !object(value.files) || !object(value.schedules)
    || Object.keys(value.files).length > 100000 || Object.keys(value.schedules).length > 200000) {
    throw new Error('Unsupported or damaged flashcard data. Restore a backup; the original data is preserved.');
  }
  validateSettings(value.settings);
  for (const [key, token] of Object.entries(value.files)) {
    if (!/^[a-f0-9]{64}$/.test(key) || typeof token !== 'string' || !/^[a-f0-9]{32}$/.test(token)) throw new Error('Invalid file identity data.');
  }
  for (const [key, s] of Object.entries(value.schedules)) {
    if (!/^[a-f0-9]{64}$/.test(key) || !object(s)
      || !exact(s, ['due', 'interval', 'ease', 'reviews', 'lapses', 'lastReviewed', 'suspended'])
      || !['due', 'interval', 'ease', 'reviews', 'lapses', 'lastReviewed'].every(n => typeof s[n] === 'number' && Number.isFinite(s[n]) && (s[n] as number) >= 0)
      || (s.interval as number) > 36500 || (s.ease as number) < 1.3 || (s.ease as number) > 5
      || !Number.isInteger(s.reviews) || !Number.isInteger(s.lapses) || typeof s.suspended !== 'boolean') throw new Error('Invalid saved schedule.');
  }
  return structuredClone(value) as unknown as Data;
}
export function inScope(file: string, settings: Settings): boolean {
  return !settings.includedFolders.length || settings.includedFolders.some(f => file.startsWith(f + '/'));
}
