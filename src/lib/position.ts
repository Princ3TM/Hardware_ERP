// The Statement of Financial Position, laid out once. The screen, the PDF and the Excel file are all made from this one list, so they cannot differ.
import { buildThemeFromHex, contrastRatio } from '../utils/theme';
export interface NotePart { line: string; title: string; side: 'A' | 'L'; v: number; w: number; /** account, what, this date, the other date */ rows: [string, string, number, number][] }
export interface Check { id: string; text: string; amount?: number; draft?: boolean; go: string }
export interface Pos {
  date: string; compare: string; yearFrom: string; compareFrom: string; first?: string; made: string; by: string; diff: number; compareDiff: number; why: string[]; checks: Check[];
  lines: { id: string; sect: Sect; title: string; note: number | null; v: number; w: number }[]; notes: { no: number; id: string; parts: NotePart[] }[]; /** code, name, type, this date, the other date. Debit is plus */ trial: [string, string, string, number, number][];
}
export type Sect = 'nca' | 'ca' | 'eq' | 'ncl' | 'cl';
export interface Row { kind: 'part' | 'section' | 'line' | 'sub' | 'grand'; id: string; label: string; note?: number | null; v: number; w: number; /** the rows this one adds up */ of?: string[] }
const c2 = (n: number) => Math.round(n * 100) / 100 || 0;
export const NOTE_TITLES: Record<string, string> = { equipment: 'Property, equipment and vehicles', stock: 'Inventory', customers: 'Customer balances', staff: 'Staff loans and advances', prepaid: 'Prepayments', otherAssets: 'Other current assets', money: 'Bank, mobile money and cash', capital: 'Owner’s capital', retained: 'Retained earnings', profit: 'Profit or (loss) for the year', drawings: 'Drawings and dividends', unsorted: 'Opening balances not yet sorted', loans: 'Loans', vendors: 'Vendor balances', salaries: 'Unpaid salaries', taxes: 'Taxes payable', deposits: 'Customer deposits and other balances' };
const PARTS: [Sect, string, string][] = [['nca', 'Non-current assets', 'Total non-current assets'], ['ca', 'Current assets', 'Total current assets'], ['eq', 'Equity', 'Total equity'], ['ncl', 'Non-current liabilities', 'Total non-current liabilities'], ['cl', 'Current liabilities', 'Total current liabilities']];
export function layout(r: Pos): Row[] {
  const out: Row[] = []; const total = (id: string, label: string, kind: 'sub' | 'grand', of: string[]) => { const x = of.map((i) => out.find((q) => q.id === i)!); out.push({ kind, id, label, of, v: c2(x.reduce((n, q) => n + q.v, 0)), w: c2(x.reduce((n, q) => n + q.w, 0)) }); };
  const head = (kind: 'part' | 'section', id: string, label: string) => out.push({ kind, id, label, v: 0, w: 0 });
  for (const [s, title, sum] of PARTS) { if (s === 'nca') head('part', 'p1', 'ASSETS'); if (s === 'eq') { total('assets', 'TOTAL ASSETS', 'grand', ['t-nca', 't-ca']); head('part', 'p2', 'EQUITY AND LIABILITIES'); } head('section', 's-' + s, title); const l = r.lines.filter((x) => x.sect === s); for (const x of l) out.push({ kind: 'line', id: x.id, label: x.title, note: x.note, v: x.v, w: x.w }); total('t-' + s, sum, 'sub', l.map((x) => x.id)); }
  total('claims', 'TOTAL EQUITY AND LIABILITIES', 'grand', ['t-eq', 't-ncl', 't-cl']); return out;
}
/** adds everything up a second time, by another road. Nothing is saved as a file unless it all agrees */
export function proof(r: Pos): string[] {
  const bad: string[] = []; const l = layout(r); const at = (id: string) => l.find((x) => x.id === id)!; for (const k of ['v', 'w'] as const) { const i = k === 'v' ? 2 : 3; if (c2(at('assets')[k] - at('claims')[k]) !== c2(k === 'v' ? r.diff : r.compareDiff)) bad.push('the two totals'); const by: Record<string, number> = {};
    for (const p of r.notes.flatMap((n) => n.parts)) { const s = c2(p.rows.reduce((n, x) => n + x[i as 2], 0)); if (s !== c2(p[k]) || s !== c2(r.lines.find((x) => x.id === p.line)?.[k] ?? NaN)) bad.push(p.title); for (const x of p.rows) by[x[0]] = (by[x[0]] || 0) + (p.side === 'A' ? 1 : -1) * x[i as 2]; } for (const t of r.trial) if (c2(by[t[0]] || 0) !== c2(t[i + 1 as 3])) bad.push(t[1]); } return [...new Set(bad)];
}
export const isDraft = (r: Pos) => !!r.diff || !!r.compareDiff || r.checks.some((c) => c.draft);
export const nothingThen = (r: Pos) => !r.first || r.compare < r.first;
/** 1,234.50, (1,234.50) for less than nothing, and a dash for nothing */
export const fig = (n: number) => (c2(n) === 0 ? '–' : n < 0 ? `(${fmt(-n)})` : fmt(n)); const fmt = (n: number) => c2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const longDay = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); export const shortDay = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** the logo's own colour for the header rows, with letters that can be read on it, and a pale tint of it for the totals */
export function colours(hex?: string) { const brand = hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#d45d1e'; const t = buildThemeFromHex(brand); return { bar: brand, on: contrastRatio(brand, '#ffffff') >= 4.5 ? '#ffffff' : '#172026', ink: t.primary, soft: t.soft, line: t.border }; }
export const words = (r: Pos): string[] => [
  `The figures come from the records in BuildForge up to ${longDay(r.date)}${nothingThen(r) ? '' : `, compared with ${longDay(r.compare)}`}. They have not been audited.`,
  'Amounts are in US dollars. Money held in other currencies is shown at the rate it was last valued at.',
  `The financial year starts on ${new Date(r.yearFrom + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}. Profit for the year counts from that day.`,
  'Property, equipment and vehicles are shown at what they cost, less depreciation. The cost, less what an item can be sold for at the end, is spread evenly over the years it will be used, from the month it was bought. Land is not depreciated.',
  'Inventory is shown at average cost.', 'Customer balances are shown in full. Nothing has been taken off for debts that may never be paid.',
  'The part of a loan that must be paid back within 12 months is a short-term loan. The rest is long-term.', 'VAT collected and VAT that can be claimed are shown as one amount.'];
export const causes = (r: Pos) => [...r.why, ...(r.why.length ? ['What to do: do not add an amount to make it balance. Look at the entries above, or put back the last good backup.'] : [])];
export const fileName = (r: Pos, company: string, ext: string) => `${company} Statement of Financial Position ${r.date}${isDraft(r) ? ' DRAFT' : ''}.${ext}`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ');
