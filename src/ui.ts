import { App, Modal, Notice, PluginSettingTab, Setting, apiVersion } from 'obsidian';
import type UltraBrain from './main.ts';
import type { Card, Rating } from './model.ts';
import { KINDS, RELEASES_URL } from './model.ts';
import { MAX_ZIP } from './zip.ts';
import { verifyPackage } from './update.ts';

export const message = (e: unknown): string => e instanceof Error ? e.message : 'The operation failed. Your notes were not changed.';
export function button(parent: HTMLElement, text: string, click: () => unknown): HTMLButtonElement {
  const b = parent.createEl('button', { text });
  b.addEventListener('click', () => { Promise.resolve().then(click).catch(e => new Notice(message(e))); });
  return b;
}
const RATINGS: Rating[] = ['again', 'hard', 'good', 'easy'];
function prompt(el: HTMLElement, card: Card, revealed: boolean): void {
  if (!card.cloze || revealed) { el.setText(card.front); return; }
  let cursor = 0;
  for (const [start, end] of [...card.cloze].sort((a, b) => a[0] - b[0])) {
    el.appendText(card.front.slice(cursor, start));
    el.createSpan({ text: '[…]', cls: 'ub-cloze' }); cursor = end;
  }
  el.appendText(card.front.slice(cursor));
}
export class Confirm extends Modal {
  constructor(app: App, private heading: string, private explanation: string, private action: () => Promise<void>) { super(app); }
  onOpen(): void {
    this.titleEl.setText(this.heading);
    this.contentEl.createEl('p', { text: this.explanation });
    const accept = button(this.contentEl, 'Confirm', async () => {
      accept.disabled = true;
      try { await this.action(); this.close(); } finally { accept.disabled = false; }
    });
    accept.addClass('mod-warning'); button(this.contentEl, 'Cancel', () => this.close());
  }
}
export class Review extends Modal {
  private index = 0;
  private revealed = false;
  private busy = false;
  private queue: Card[];
  constructor(private plugin: UltraBrain, cards: Card[]) { super(plugin.app); this.queue = [...cards]; this.modalEl.addClass('ub-review'); }
  onOpen(): void {
    this.titleEl.setText('Ultra-Brain');
    // Registered exactly once, always reading current state.
    this.scope.register([], ' ', evt => { evt.preventDefault(); this.reveal(); return false; });
    RATINGS.forEach((rating, i) => this.scope.register([], String(i + 1), evt => {
      evt.preventDefault(); void this.choose(rating); return false;
    }));
    this.render();
  }
  private reveal(): void { if (!this.busy && !this.revealed) { this.revealed = true; this.render(); } }
  private render(): void {
    const el = this.contentEl; el.empty();
    const card = this.queue[this.index];
    if (!card) { el.createEl('p', { text: 'Session complete.' }); button(el, 'Close', () => this.close()); return; }
    el.createDiv({ text: `${this.index + 1} / ${this.queue.length} · ${card.deck}`, cls: 'ub-meta' });
    const face = el.createDiv({ cls: 'ub-face' }); prompt(face, card, this.revealed);
    if (this.revealed) {
      if (!card.cloze) el.createDiv({ text: card.back, cls: 'ub-answer' });
      const row = el.createDiv({ cls: 'ub-actions' });
      if (this.plugin.store.settings.spacedRepetition) for (const r of RATINGS) button(row, r[0]!.toUpperCase() + r.slice(1), () => this.choose(r)).disabled = this.busy;
      else button(row, 'Next', () => this.next()).disabled = this.busy;
    } else button(el, 'Show answer · Space', () => this.reveal()).disabled = this.busy;
    button(el, 'Suspend card', async () => {
      if (this.busy) return; this.busy = true; this.render();
      try { this.plugin.ready(); await this.plugin.store.suspend(card.id, true); this.next(); }
      finally { this.busy = false; this.render(); }
    }).disabled = this.busy;
  }
  private async choose(rating: Rating): Promise<void> {
    const card = this.queue[this.index];
    if (!card || this.busy || !this.revealed || !this.plugin.store.settings.spacedRepetition) return;
    this.busy = true; this.render();
    try {
      this.plugin.ready(); await this.plugin.store.review(card.id, rating);
      if (rating === 'again') this.queue.push(card);
      this.next();
    } catch (e) { new Notice(message(e)); }
    finally { this.busy = false; this.render(); }
  }
  private next(): void { this.index++; this.revealed = false; this.render(); }
}
export class Browser extends Modal {
  constructor(private plugin: UltraBrain, private cards: Card[]) { super(plugin.app); this.modalEl.addClass('ub-browser'); }
  onOpen(): void {
    this.titleEl.setText(`All flashcards (${this.cards.length})`);
    const input = this.contentEl.createEl('input', { type: 'search', placeholder: 'Search questions, answers or decks' });
    input.addClass('ub-search');
    const list = this.contentEl.createDiv({ cls: 'ub-list' });
    const render = () => {
      list.empty(); const q = input.value.toLocaleLowerCase();
      const matches = this.cards.filter(c => [c.front, c.back, c.deck].some(t => t.toLocaleLowerCase().includes(q)));
      list.createEl('p', { text: `${matches.length} matches; showing up to 200. Narrow your search for more.` });
      for (const card of matches.slice(0, 200)) {
        const row = list.createDiv({ cls: 'ub-row' });
        button(row, card.front, () => { this.close(); return this.plugin.openCard(card); }).addClass('ub-question');
        const s = this.plugin.store.schedule(card.id);
        row.createSpan({ text: `${card.deck} · ${s?.suspended ? 'suspended' : !s?.lastReviewed ? 'new' : s.due <= Date.now() ? 'due' : 'scheduled'}`, cls: 'ub-meta' });
        button(row, 'Review', () => { this.close(); return this.plugin.review([card], true); });
        button(row, s?.suspended ? 'Unsuspend' : 'Suspend', async () => { this.plugin.ready(); await this.plugin.store.suspend(card.id, !s?.suspended); render(); });
        button(row, 'Reset', () => new Confirm(this.app, 'Reset this card?', 'This removes this card’s review history. Your note is unchanged.', async () => {
          this.plugin.ready(); await this.plugin.store.reset(card.id); render();
        }).open());
      }
    };
    input.addEventListener('input', render); render();
  }
}
export class Decks extends Modal {
  constructor(private plugin: UltraBrain, private cards: Card[]) { super(plugin.app); }
  onOpen(): void {
    this.titleEl.setText('Choose a deck');
    const decks = new Set<string>();
    for (const c of this.cards) { const parts = c.deck.split('/'); for (let i = 1; i <= parts.length; i++) decks.add(parts.slice(0, i).join('/')); }
    if (!decks.size) this.contentEl.createEl('p', { text: 'No cards in the selected folders.' });
    for (const deck of [...decks].sort()) {
      const cards = this.cards.filter(c => c.deck === deck || c.deck.startsWith(deck + '/'));
      const due = this.plugin.queue(cards).length;
      button(this.contentEl, `${deck} · ${due} ready / ${cards.length} total`, () => { this.close(); this.plugin.review(cards); }).addClass('ub-deck');
    }
  }
}
export class ImportUpdate extends Modal {
  constructor(private plugin: UltraBrain) { super(plugin.app); this.modalEl.addClass('ub-import'); }
  onOpen(): void {
    this.titleEl.setText('Import a release ZIP');
    const el = this.contentEl;
    el.createEl('p', { text: 'Download the Ultra-Brain release ZIP and SHA256SUMS from your trusted GitHub release. No download or update check runs inside this plugin.' });
    const link = el.createEl('a', { text: 'Open GitHub releases', href: RELEASES_URL }); link.target = '_blank'; link.rel = 'noopener noreferrer';
    const label = el.createEl('label', { text: 'Release ZIP (up to 4 MiB)' });
    const input = label.createEl('input', { type: 'file', attr: { accept: '.zip,application/zip' } });
    const hashLabel = el.createEl('label', { text: 'ZIP SHA-256 from SHA256SUMS' });
    const checksum = hashLabel.createEl('input', { type: 'text', placeholder: '64 hexadecimal characters' });
    checksum.maxLength = 64; checksum.spellcheck = false; checksum.addClass('ub-search');
    const status = el.createEl('p', { cls: 'ub-meta' });
    const check = button(el, 'Verify package', async () => {
      this.plugin.ready();
      const file = input.files?.[0];
      if (!file || file.size > MAX_ZIP) throw new Error('Choose a release ZIP smaller than 4 MiB.');
      check.disabled = true; status.setText('Checking the ZIP and every installation file…');
      try {
        const pkg = await verifyPackage(new Uint8Array(await file.arrayBuffer()), checksum.value, this.plugin.manifest.version, apiVersion);
        status.setText(`Verified version ${pkg.version}.`);
        new Confirm(this.app, `Install Ultra-Brain ${pkg.version}?`,
          `This replaces executable plugin code from ${this.plugin.manifest.version} with ${pkg.version}. A local recovery copy will be kept. Notes and scheduling data are not replaced. The checksum checks integrity; it is not an author signature. Only proceed with a release you trust. Restart Obsidian after installation.`,
          async () => { await this.plugin.install(pkg); this.close(); }).open();
      } catch (e) { status.setText(message(e)); }
      finally { check.disabled = false; }
    });
    button(el, 'Cancel', () => this.close());
  }
}
export class SettingsTab extends PluginSettingTab {
  constructor(app: App, private plugin: UltraBrain) { super(app, plugin); }
  display(): void {
    const el = this.containerEl; el.empty(); const s = this.plugin.store.settings;
    el.createEl('h2', { text: 'Ultra-Brain' });
    el.createEl('p', { text: 'Offline by design. No telemetry, accounts, remote content or automatic update checks. Card content remains in your notes.' });
    const save = (p: Parameters<UltraBrain['store']['patchSettings']>[0]) => {
      void Promise.resolve().then(() => { this.plugin.ready(); return this.plugin.store.patchSettings(p); })
        .then(() => this.plugin.refreshEditors()).catch(e => new Notice(message(e)));
    };
    new Setting(el).setName('Spaced repetition').setDesc('Turn off for an unscheduled flip-through. Existing history is retained.').addToggle(t => t.setValue(s.spacedRepetition).onChange(v => save({ spacedRepetition: v })));
    new Setting(el).setName('New cards per session').setDesc('0–1000; already due cards are not capped.').addText(t => t.setValue(String(s.newPerSession)).onChange(v => { if (/^\d+$/.test(v) && Number(v) <= 1000) save({ newPerSession: Number(v) }); }));
    new Setting(el).setName('Deck tag prefix').setDesc('Letters, digits, underscore or hyphen; default: deck.').addText(t => t.setValue(s.deckPrefix).onChange(v => { if (/^[a-zA-Z0-9_-]{1,32}$/.test(v)) save({ deckPrefix: v }); }));
    new Setting(el).setName('Included folders').setDesc('One vault-relative folder per line. Empty means all Markdown notes when you request a vault scan. Folder names are stored as this explicit setting.').addTextArea(t => {
      t.setValue(s.includedFolders.join('\n')); t.inputEl.addEventListener('change', () => save({ includedFolders: t.getValue().split('\n').map(v => v.trim()).filter(Boolean) }));
    });
    for (const kind of KINDS) new Setting(el).setName(`${kind} cards`).setDesc('Turning syntax off retains its saved schedules.').addToggle(t => t.setValue(s.enabled[kind]).onChange(v => save({ enabled: { [kind]: v } })));
    new Setting(el).setName('Install a downloaded release ZIP').setDesc('Manual verification, explicit confirmation and a recovery copy; restart required.').addButton(b => b.setButtonText('Import ZIP…').onClick(() => new ImportUpdate(this.plugin).open()));
    new Setting(el).setName('Clear all review history').setDesc('Removes opaque scheduling records. Keeps settings and note identities. Does not edit notes.').addButton(b => b.setButtonText('Clear history…').setWarning().onClick(() => new Confirm(this.app, 'Clear every card’s history?', 'This permanently removes the current review history. External backups may retain it. Notes are unchanged.', async () => { this.plugin.ready(); await this.plugin.store.clearHistory(); new Notice('Review history cleared.'); }).open()));
    el.createEl('p', { text: 'Inspired by Joey Clancy’s Simple Flashcards (MIT). Ultra-Brain is an independent implementation by Archetype444. The plugin is open source; the Obsidian host is proprietary.' });
  }
}
