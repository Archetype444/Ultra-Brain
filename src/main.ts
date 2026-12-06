import { MarkdownView, Notice, Plugin, TFile, TFolder } from 'obsidian';
import { EditorView } from '@codemirror/view';
import type { Card } from './model.ts';
import { ID, inScope } from './model.ts';
import { parse } from './parser.ts';
import { Store } from './store.ts';
import { Browser, Decks, ImportUpdate, Review, SettingsTab, message } from './ui.ts';
import { Updater } from './update.ts';
import type { VerifiedPackage } from './update.ts';
import { inlineActive, inlineExtension, refreshInline, toggleInline } from './inline.ts';

export default class UltraBrain extends Plugin {
  store!: Store;
  private updater!: Updater;
  private renameTail: Promise<void> = Promise.resolve();
  private restartPending = false;
  private scanning = false;
  private updating = false;
  async onload(): Promise<void> {
    const expected = `${this.app.vault.configDir}/plugins/${ID}`;
    if (this.manifest.dir !== expected) throw new Error('Install Ultra-Brain in its standard plugin folder.');
    this.updater = new Updater(this.app.vault.adapter, this.app.vault.configDir);
    if (await this.updater.recover()) {
      this.restartPending = true;
      new Notice('Ultra-Brain recovered an interrupted update. Restart Obsidian before using it.');
      return;
    }
    this.store = new Store(this); await this.store.load();
    this.addSettingTab(new SettingsTab(this.app, this));
    this.addRibbonIcon('layers', 'Ultra-Brain: review current note', () => this.run(() => this.reviewCurrent()));
    this.addCommand({ id: 'review-current', name: 'Review current note', callback: () => this.run(() => this.reviewCurrent()) });
    this.addCommand({ id: 'review-vault', name: 'Review due cards in included folders', callback: () => this.run(async () => this.review(await this.scan())) });
    this.addCommand({ id: 'review-deck', name: 'Choose a deck', callback: () => this.run(async () => new Decks(this, await this.scan()).open()) });
    this.addCommand({ id: 'browse', name: 'Browse flashcards', callback: () => this.run(async () => new Browser(this, await this.scan()).open()) });
    this.addCommand({ id: 'import-update', name: 'Import downloaded release ZIP', callback: () => this.run(async () => new ImportUpdate(this).open()) });
    this.addCommand({ id: 'toggle-inline', name: 'Toggle inline review in current note', callback: () => this.run(async () => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      const cm = view && this.cm(view);
      if (!cm || !view?.file || !inScope(view.file.path, this.store.settings)) throw new Error('Open an included Markdown note in the editor first.');
      cm.dispatch({ effects: toggleInline.of(!inlineActive(cm)) });
    }) });
    this.registerEditorExtension(inlineExtension({
      settings: () => this.store.settings,
      path: cm => this.editorPath(cm),
      rate: async (path, seeds, rating) => {
        this.ready(); if (!inScope(path, this.store.settings)) throw new Error('This note is outside included folders.');
        await this.renameTail;
        if (!this.store.settings.spacedRepetition) return;
        for (const card of await this.store.cards(path, seeds)) await this.store.review(card.id, rating);
      },
      error: e => new Notice(message(e)),
    }));
    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
      // Keep identity through file/folder renames while the plugin is enabled.
      this.renameTail = this.renameTail.then(async () => {
        if (file instanceof TFile && file.extension === 'md') await this.store.rename(oldPath, file.path);
        else if (file instanceof TFolder) for (const note of this.app.vault.getMarkdownFiles()) {
          if (note.path.startsWith(file.path + '/')) await this.store.rename(oldPath + note.path.slice(file.path.length), note.path);
        }
      }).catch(e => { new Notice('Ultra-Brain could not preserve a renamed identity: ' + message(e)); });
    }));
    this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor, info) => {
      if (!info.file || !inScope(info.file.path, this.store.settings)) return;
      const file = info.file; const line = editor.getCursor().line;
      let seeds;
      try { seeds = parse(editor.getValue(), this.store.settings).filter(c => c.line <= line && line <= c.endLine); } catch { return; }
      if (seeds.length) menu.addItem(item => item.setTitle('Ultra-Brain: review this card').setIcon('layers').onClick(() => this.run(async () => {
        await this.renameTail; this.review(await this.store.cards(file.path, seeds), true);
      })));
    }));
  }
  ready(): void { if (this.restartPending || this.updating) throw new Error('Restart Obsidian after the plugin update before continuing.'); }
  private run(action: () => Promise<unknown>): void { void Promise.resolve().then(() => { this.ready(); return action(); }).catch(e => new Notice(message(e))); }
  private cm(view: MarkdownView): EditorView | null { return (view.editor as unknown as { cm?: EditorView }).cm ?? null; }
  private editorPath(cm: EditorView): string | null {
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) if (leaf.view instanceof MarkdownView && this.cm(leaf.view) === cm) {
      const path = leaf.view.file?.path;
      return path && inScope(path, this.store.settings) ? path : null;
    }
    return null;
  }
  refreshEditors(): void {
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) if (leaf.view instanceof MarkdownView) this.cm(leaf.view)?.dispatch({ effects: refreshInline.of(null) });
  }
  private async reviewCurrent(): Promise<void> {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view?.file || !inScope(view.file.path, this.store.settings)) throw new Error('Open a Markdown note within included folders.');
    await this.renameTail;
    this.review(await this.store.cards(view.file.path, parse(view.editor.getValue(), this.store.settings)));
  }
  async scan(): Promise<Card[]> {
    this.ready(); if (this.scanning) throw new Error('A scan is already running.'); this.scanning = true;
    try {
      await this.renameTail; const cards: Card[] = []; const settings = this.store.settings;
      for (const file of this.app.vault.getMarkdownFiles()) {
        if (!inScope(file.path, settings)) continue;
        const next = await this.store.cards(file.path, parse(await this.app.vault.cachedRead(file), settings));
        if (cards.length + next.length > 50000) throw new Error('The scan exceeds 50,000 cards. Choose fewer included folders.');
        cards.push(...next);
      }
      return cards;
    } finally { this.scanning = false; }
  }
  queue(cards: Card[], all = false): Card[] {
    const settings = this.store.settings;
    const eligible = cards.filter(c => !this.store.schedule(c.id)?.suspended);
    if (all || !settings.spacedRepetition) return eligible;
    const due = eligible.filter(c => { const s = this.store.schedule(c.id); return !!s?.lastReviewed && s.due <= Date.now(); });
    due.sort((a, b) => this.store.schedule(a.id)!.due - this.store.schedule(b.id)!.due);
    const fresh = eligible.filter(c => !this.store.schedule(c.id)?.lastReviewed).slice(0, settings.newPerSession);
    return [...due, ...fresh];
  }
  review(cards: Card[], all = false): void {
    this.ready(); const queue = this.queue(cards, all);
    if (!queue.length) { new Notice('No flashcards ready in this selection.'); return; }
    new Review(this, queue).open();
  }
  async openCard(card: Card): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(card.file);
    if (file instanceof TFile) await this.app.workspace.getLeaf(false).openFile(file, { eState: { line: card.line } });
  }
  async install(pkg: VerifiedPackage): Promise<void> {
    this.ready(); this.updating = true;
    try {
      await this.store.flush(); await this.renameTail;
      await this.updater.install(pkg, this.manifest.version);
      this.restartPending = true; new Notice(`Ultra-Brain ${pkg.version} installed. Restart Obsidian to load it.`, 15000);
    } finally { this.updating = false; }
  }
}
