// Every word on the screens can be changed by the company. The build wraps each piece of text in _t(), and the company's own words are looked up here.
let mine: Record<string, string> = {};
const shown = new Map<string, string>(); // what is on the screen -> the original words
export const setTexts = (t: Record<string, string> | undefined) => { mine = t || {}; };
export const originalOf = (s: string) => shown.get(s);
export function _t(key: string, ...v: unknown[]): string {
  const s = mine[key] ?? key; const out = v.length ? s.replace(/\{(\d)\}/g, (_, i) => String(v[+i] ?? '')) : s;
  if (shown.size > 6000) shown.clear(); shown.set(out, key); return out;
}
