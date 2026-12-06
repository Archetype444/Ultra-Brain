export class Element {
  text = ''; children: Element[] = []; disabled = false; listeners: Record<string, (() => unknown)[]> = {};
  tag = 'div';
  createEl(tag: string, opts: { text?: string } = {}) { const e = new Element(); e.tag = tag; e.text = opts.text ?? ''; this.children.push(e); return e; }
  createDiv(opts = {}) { return this.createEl('div', opts); }
  createSpan(opts = {}) { return this.createEl('span', opts); }
  appendText(text: string) { this.children.push(Object.assign(new Element(), { text })); }
  setText(s: string) { this.text = s; }
  addClass() {} empty() { this.children = []; this.text = ''; }
  addEventListener(name: string, fn: () => unknown) { (this.listeners[name] ??= []).push(fn); }
}
export class App {}
export class Modal {
  contentEl = new Element(); titleEl = new Element(); modalEl = new Element(); app: App;
  scope = { keys: [] as { key: string; fn: (e: { preventDefault(): void }) => unknown }[], register(_m: string[], key: string, fn: (e: { preventDefault(): void }) => unknown) { this.keys.push({ key, fn }); } };
  constructor(app: App) { this.app = app; }
  open() {} close() {}
}
export class Notice { static messages: string[] = []; constructor(text: string) { Notice.messages.push(text); } }
export class PluginSettingTab {}
export class Setting {}
export const apiVersion = '1.16.0';
