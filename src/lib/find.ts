// What a person means when they type in a search box. 25, inv25, INV-25 and INV-2026-00025 are the same record.
const NUM = /^([a-z]{0,6})[ -]*(?:(\d{4})[ -]+)?0*(\d{1,9})$/;
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** 0 is the very record asked for, 1 begins like it, 2 has it somewhere, -1 is not it */
export function rank(q: string, no: string | undefined, words: (string | number | undefined | null)[] = []): number {
  const t = q.trim().toLowerCase(); if (!t) return 0; const n = (no || '').toLowerCase(); if (n && (n === t || (plain(t) && plain(n) === plain(t)))) return 0; const all = words.filter((w) => w !== undefined && w !== null && w !== '').flatMap((w) => { const x = String(w).toLowerCase(); return x.startsWith('+263') ? [x, '0' + x.slice(4)] : [x]; }); if (all.includes(t) || (/^\+?[0-9 ()-]{6,}$/.test(t) && all.some((w) => /^[+0]/.test(w) && w.replace(/\D/g, '').includes(t.replace(/\D/g, ''))))) return 0;
  const m = t.match(NUM); if (m && n) { const r = n.match(/^([a-z]*)-?(?:(\d{4})-)?0*(\d+)$/); if (r && r[3] === m[3] && r[1].startsWith(m[1]) && (!m[2] || m[2] === r[2])) return 0; }
  if (all.some((w) => w.startsWith(t)) || (n && n.startsWith(t))) return 1; const hay = [n, ...all].join(' '); return t.split(/\s+/).every((w) => hay.includes(w)) ? 2 : -1;
}
/** the ones that match, closest first. The order they came in is kept among equals */
export function sift<T>(list: T[], q: string, no: (x: T) => string | undefined, words?: (x: T) => (string | number | undefined | null)[]): T[] {
  if (!q.trim()) return list; const out: { x: T; r: number; i: number }[] = []; list.forEach((x, i) => { const r = rank(q, no(x), words?.(x)); if (r >= 0) out.push({ x, r, i }); }); return out.sort((a, b) => a.r - b.r || a.i - b.i).map((o) => o.x);
}
interface Item { sku: string; barcode?: string; name: string; supplierName?: string; category?: string }
export const siftItems = <T extends Item>(list: T[], q: string) => sift(list, q, (p) => p.sku, (p) => [p.barcode, p.name, p.supplierName, p.category]);
/** for the till: the one item a scanned barcode or a typed number stands for. A barcode wins, then the full number, then the short one if only one item has it */
export function theItem<T extends Item>(list: T[], q: string): T | undefined {
  const t = q.trim().toLowerCase(); if (!t) return undefined; const one = list.find((p) => (p.barcode || '').toLowerCase() === t) || list.find((p) => p.sku.toLowerCase() === t); if (one) return one; const same = list.filter((p) => rank(t, p.sku) === 0); return same.length === 1 ? same[0] : undefined;
}
