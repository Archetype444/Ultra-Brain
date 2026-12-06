import { RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType } from '@codemirror/view';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';
import type { Rating, Seed, Settings } from './model.ts';
import { parse } from './parser.ts';
export const toggleInline = StateEffect.define<boolean>();
export const refreshInline = StateEffect.define<null>();
const active = StateField.define<boolean>({ create: () => false, update(value, tr) {
  for (const e of tr.effects) if (e.is(toggleInline)) value = e.value;
  return value;
} });
export const inlineActive = (view: EditorView): boolean => view.state.field(active, false) ?? false;
interface Controller {
  settings(): Settings;
  path(view: EditorView): string | null;
  rate(path: string, seeds: Seed[], rating: Rating): Promise<void>;
  error(e: unknown): void;
}
class Controls extends WidgetType {
  constructor(private state: 'hidden' | 'revealed' | 'saving' | 'done', private sr: boolean,
    private reveal: () => void, private rate: (rating: Rating) => void) { super(); }
  toDOM(view: EditorView): HTMLElement {
    const el = view.dom.ownerDocument.createElement('span'); el.className = 'ub-inline-controls';
    if (this.state === 'done' || this.state === 'saving') { el.textContent = this.state === 'done' ? '✓ reviewed' : 'Saving…'; return el; }
    const add = (label: string, action: () => void) => {
      const b = el.ownerDocument.createElement('button'); b.type = 'button'; b.textContent = label;
      b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', e => { e.preventDefault(); action(); }); el.append(b);
    };
    if (this.state === 'hidden') add('Reveal', this.reveal);
    else if (!this.sr) add('Done', () => this.rate('good'));
    else for (const r of ['again', 'hard', 'good', 'easy'] as Rating[]) add(r[0]!.toUpperCase() + r.slice(1), () => this.rate(r));
    return el;
  }
  ignoreEvent(): boolean { return true; }
}
export function inlineExtension(controller: Controller): Extension {
  return [active, ViewPlugin.fromClass(class {
    decorations: DecorationSet = Decoration.none;
    private revealed = new Set<number>(); private done = new Set<number>(); private pending = new Set<number>();
    private alive = true;
    constructor(view: EditorView) { this.build(view); }
    destroy(): void { this.alive = false; }
    update(u: ViewUpdate): void {
      if (u.docChanged) { this.revealed.clear(); this.done.clear(); }
      if (u.docChanged || u.viewportChanged || u.transactions.some(t => t.effects.some(e => e.is(toggleInline) || e.is(refreshInline)))) this.build(u.view);
    }
    private build(view: EditorView): void {
      const builder = new RangeSetBuilder<Decoration>();
      const path = controller.path(view);
      if (!inlineActive(view) || !path) { this.decorations = builder.finish(); return; }
      const text = view.state.doc.toString();
      let seeds: Seed[];
      try { seeds = parse(text, controller.settings()); }
      catch { this.decorations = builder.finish(); return; }
      const groups = new Map<number, Seed[]>();
      for (const seed of seeds) { const g = groups.get(seed.line) ?? []; g.push(seed); groups.set(seed.line, g); }
      const ranges: { from: number; to: number; decoration: Decoration }[] = [];
      for (const [line, cards] of groups) {
        const revealed = this.revealed.has(line) || this.done.has(line);
        if (!revealed) {
          const seen = new Set<string>();
          for (const c of cards) for (const h of c.hidden) {
            const k = `${h.line}:${h.start}:${h.end}`;
            if (seen.has(k)) continue; seen.add(k);
            const docLine = view.state.doc.line(h.line + 1);
            if (h.end > h.start && h.end <= docLine.length) ranges.push({ from: docLine.from + h.start, to: docLine.from + h.end, decoration: Decoration.mark({ class: 'ub-inline-hidden' }) });
          }
        }
        const end = view.state.doc.line(Math.max(...cards.map(c => c.endLine)) + 1).to;
        const state = this.pending.has(line) ? 'saving' : this.done.has(line) ? 'done' : revealed ? 'revealed' : 'hidden';
        ranges.push({ from: end, to: end, decoration: Decoration.widget({ side: 1, widget: new Controls(state, controller.settings().spacedRepetition,
          () => { this.revealed.add(line); view.dispatch({ effects: refreshInline.of(null) }); },
          rating => {
            if (!this.alive || this.pending.has(line) || this.done.has(line)) return;
            if (controller.path(view) !== path || view.state.doc.toString() !== text) { controller.error(new Error('The note changed. Toggle inline review again.')); return; }
            this.pending.add(line); view.dispatch({ effects: refreshInline.of(null) });
            void controller.rate(path, cards, rating).then(() => {
              if (this.alive && controller.path(view) === path && view.state.doc.toString() === text) this.done.add(line);
            }).catch(e => controller.error(e)).finally(() => { this.pending.delete(line); if (this.alive) view.dispatch({ effects: refreshInline.of(null) }); });
          }) }) });
      }
      ranges.sort((a, b) => a.from - b.from || a.decoration.startSide - b.decoration.startSide || a.to - b.to);
      for (const r of ranges) builder.add(r.from, r.to, r.decoration);
      this.decorations = builder.finish();
    }
  }, { decorations: v => v.decorations })];
}
