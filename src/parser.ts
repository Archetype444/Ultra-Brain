import type { HiddenSpan, Kind, Seed, Settings } from './model.ts';

export const MAX_NOTE_BYTES = 2 * 1024 * 1024;
const bullet = /^(\s*)(?:[-+*]|\d+[.)])\s+(.*)$/;
const width = (s: string): number => s.replace(/\t/g, '    ').length;
interface Line { body: string; indent: number; offset: number }
function asBullet(text: string): Line | null {
  const m = bullet.exec(text);
  return m ? { body: m[2]!, indent: width(m[1]!), offset: text.length - m[2]!.length } : null;
}
// A mask prevents delimiters in code, escaped characters, and inline math
// from becoming card syntax. No note content is evaluated or rendered as HTML.
function mask(text: string): boolean[] {
  const result = Array<boolean>(text.length).fill(false);
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') { result[i] = true; if (i + 1 < text.length) result[++i] = true; continue; }
    if (text[i] !== '`' && text[i] !== '$') continue;
    const ch = text[i]!;
    let n = 1;
    while (text[i + n] === ch) n++;
    const delimiter = ch.repeat(n);
    const end = text.indexOf(delimiter, i + n);
    if (end < 0) { i += n - 1; continue; }
    for (let j = i; j < end + n; j++) result[j] = true;
    i = end + n - 1;
  }
  return result;
}
function deckOf(text: string, prefix: string): { deck?: string; text: string } {
  const hidden = mask(text);
  const re = new RegExp(`(^|\\s)#${prefix}(?:/([\\p{L}\\p{N}_/-]+))?(?=\\s|$)`, 'gu');
  let deck: string | undefined;
  const stripped = text.replace(re, (match: string, lead: string, name: string | undefined, offset: number) => {
    if (hidden[offset + lead.length]) return match;
    deck ??= name || 'Default';
    return lead;
  });
  return { deck, text: stripped.trimEnd() };
}
function blocked(lines: string[]): boolean[] {
  const result = Array<boolean>(lines.length).fill(false);
  let fence: { ch: string; count: number } | null = null;
  let math = false;
  lines.forEach((line, i) => {
    const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      result[i] = true;
      if (m && m[1]![0] === fence.ch && m[1]!.length >= fence.count && !m[2]!.trim()) fence = null;
    } else if (m && !math) {
      result[i] = true; fence = { ch: m[1]![0]!, count: m[1]!.length };
    } else if (/^\s*\$\$\s*$/.test(line)) {
      result[i] = true; math = !math;
    } else if (math) result[i] = true;
  });
  return result;
}
function clozes(text: string): { clean: string; groups: { start: number; end: number; sourceStart: number; sourceEnd: number; group: string }[] } {
  const hidden = mask(text);
  let clean = '';
  const groups: { start: number; end: number; sourceStart: number; sourceEnd: number; group: string }[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{' && !hidden[i]) {
      const end = text.indexOf('}', i + 1);
      if (end > i + 1 && !text.slice(i + 1, end).includes('{') && !hidden[end]) {
        const inner = text.slice(i + 1, end);
        const numbered = /^(\d{1,6})\|(.+)$/.exec(inner);
        const value = numbered ? numbered[2]! : inner;
        const group = numbered ? 'g' + numbered[1] : 'u' + groups.length;
        const start = clean.length;
        clean += value;
        groups.push({ start, end: clean.length, sourceStart: i + 1 + (numbered ? numbered[1]!.length + 1 : 0), sourceEnd: end, group });
        i = end; continue;
      }
    }
    clean += text[i]!;
  }
  return { clean, groups };
}
/** Pure parser. No IO, no writes, and no HTML interpretation. */
export function parse(text: string, settings: Settings): Seed[] {
  if (new TextEncoder().encode(text).byteLength > MAX_NOTE_BYTES) throw new Error('A note exceeds the 2 MiB parsing limit.');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const skip = blocked(lines);
  const cards: Seed[] = [];
  let fallback = 'Default';
  for (let i = 0; i < lines.length; i++) {
    if (!skip[i]) { const d = deckOf(lines[i]!, settings.deckPrefix).deck; if (d) { fallback = d; break; } }
  }
  const emit = (s: Omit<Seed, 'occurrence'>) => { cards.push({ ...s, occurrence: 0 }); };
  for (let i = 0; i < lines.length; i++) {
    if (skip[i]) continue;
    const header = asBullet(lines[i]!);
    if (!header) continue;
    const headerInfo = deckOf(header.body, settings.deckPrefix);
    if (!/:::\s*$/.test(headerInfo.text) || mask(headerInfo.text)[headerInfo.text.lastIndexOf(':::')]) continue;
    let childIndent: number | undefined;
    let last = i;
    for (let j = i + 1; j < lines.length; j++) {
      const raw = lines[j]!;
      if (!raw.trim()) { last = j; continue; }
      const indent = width(/^\s*/.exec(raw)![0]);
      if (indent <= header.indent) break;
      last = j;
      const item = asBullet(raw);
      if (!item || skip[j]) continue;
      childIndent ??= item.indent;
      if (item.indent !== childIndent) continue;
      const info = deckOf(item.body, settings.deckPrefix);
      const body = info.text.trim();
      if (/:::\s*$/.test(body)) continue;
      const deck = info.deck ?? headerInfo.deck ?? fallback;
      const base = { line: j, endLine: j, deck, hidden: [] as HiddenSpan[] };
      const protectedText = mask(body);
      if (settings.enabled.multiline && body.endsWith(';;') && !protectedText[body.length - 2]) {
        const front = body.slice(0, -2).trim();
        const answer: string[] = [];
        const hidden: HiddenSpan[] = [];
        let endLine = j;
        for (let k = j + 1; k < lines.length; k++) {
          const child = lines[k]!;
          if (child.trim() && width(/^\s*/.exec(child)![0]) <= item.indent) break;
          answer.push(asBullet(child)?.body ?? child.trim());
          if (child.trim()) { hidden.push({ line: k, start: 0, end: child.length }); endLine = k; }
        }
        const back = answer.join('\n').trim();
        if (front && back) emit({ ...base, kind: 'multiline', front, back, variant: '', endLine, hidden });
        continue;
      }
      if (settings.enabled.cloze) {
        const c = clozes(body);
        if (c.groups.length) {
          for (const group of new Set(c.groups.map(g => g.group))) {
            const parts = c.groups.filter(g => g.group === group);
            // Source offsets use the unstripped line; tags at the end do not
            // affect positions. Other placements fall back to no visual blur.
            const sourceOffset = raw.indexOf(body);
            const hidden = sourceOffset < 0 ? [] : parts.map(g => ({ line: j, start: sourceOffset + g.sourceStart, end: sourceOffset + g.sourceEnd }));
            emit({ ...base, kind: 'cloze', front: c.clean, back: parts.map(p => c.clean.slice(p.start, p.end)).join(', '),
              variant: group, cloze: parts.map(p => [p.start, p.end]), hidden });
          }
          continue;
        }
      }
      const possibilities: { delimiter: string; kind: Kind; at: number }[] = [];
      for (const [delimiter, kind] of [['::', 'basic'], ['>>', 'forward'], ['<<', 'backward'], ['<>', 'bidirectional']] as const) {
        if (!settings.enabled[kind]) continue;
        let at = body.indexOf(delimiter);
        while (at >= 0) {
          if (!protectedText[at] && body.slice(0, at).trim() && body.slice(at + 2).trim()) { possibilities.push({ delimiter, kind, at }); break; }
          at = body.indexOf(delimiter, at + 2);
        }
      }
      possibilities.sort((a, b) => a.at - b.at);
      const found = possibilities[0];
      if (!found) continue;
      const left = body.slice(0, found.at).trim();
      const right = body.slice(found.at + 2).trim();
      const sourceOffset = raw.indexOf(body);
      const hidden = sourceOffset < 0 ? [] : [{ line: j, start: sourceOffset + (found.kind === 'backward' ? 0 : found.at + 2), end: sourceOffset + (found.kind === 'backward' ? found.at : body.length) }];
      emit({ ...base, kind: found.kind, front: found.kind === 'backward' ? right : left,
        back: found.kind === 'backward' ? left : right, variant: found.kind === 'bidirectional' ? 'fwd' : '', hidden });
      if (found.kind === 'bidirectional') emit({ ...base, kind: found.kind, front: right, back: left, variant: 'rev', hidden });
    }
    i = last;
  }
  const occurrences = new Map<string, number>();
  for (const card of cards) {
    const key = JSON.stringify([card.kind, card.front, card.back, card.variant]);
    card.occurrence = occurrences.get(key) ?? 0; occurrences.set(key, card.occurrence + 1);
  }
  return cards;
}
