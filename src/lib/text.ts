// Every word on the screens can be changed by the company. The build wraps each piece of text in _t(), and the company's own words are looked up here.
let mine: Record<string, string> = {}; let owner = '';
const OWNER = /\b(only|ask) the owner\b|^the owner can always\b|\bthe owner (allows|gets)\b/i; // where "owner" means the login role, which the company may have renamed
const shown = new Map<string, string>(); // what is on the screen -> the original words
export const setTexts = (t: Record<string, string> | undefined, ownerName = '') => { mine = t || {}; owner = /owner/i.test(ownerName) ? '' : ownerName; };
export const originalOf = (s: string) => shown.get(s);
export function _t(key: string, ...v: unknown[]): string {
  const s = mine[key] ?? (owner && OWNER.test(key) ? key.replace(/\b(t)he owner\b/gi, (_, t) => `${t}he ${owner}`) : key); const out = v.length ? s.replace(/\{(\d)\}/g, (_, i) => String(v[+i] ?? '')) : s;
  if (shown.size > 6000) shown.clear(); shown.set(out, key); return out;
}
