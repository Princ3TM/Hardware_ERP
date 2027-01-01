import { DEFAULT_CATEGORIES } from '../types';
import type {
  Contractor,
  BankPlace,
  Currency,
  BillOfQuantities,
  BoqItem,
  BoqSection,
  CurrencyCode,
  Product,
  Sale,
  ShopSettings,
  TradeDocument,
} from '../types';

let rates: Record<string, number> = {};
let currencies: Currency[] = [];
/** the company's own currencies and rates, set when its settings arrive */
export function setMoneyRules(r: Record<string, number>, c: Currency[]) { rates = r || {}; currencies = c || []; }
export const rateOf = (code: string) => (code === 'USD' ? 1 : Number(rates[code]) || 0);
export const symbolOf = (code: string) => (code === 'USD' ? '$' : (currencies.find((c) => c.code === code)?.symbol || code) + ' ');
export const currencyName = (code: string) => currencies.find((c) => c.code === code)?.name || (code === 'ZWG' ? 'ZiG' : code);
const figures = (v: number) => (Object.is(v, -0) ? 0 : v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** an amount that is already in that currency */
export const amountIn = (v: number, code: string) => (v < 0 ? '-' : '') + symbolOf(code) + figures(Math.abs(v));
/** a US dollar amount, shown in the currency picked at the top */
export function formatMoney(usdAmount: number, displayCurrency: CurrencyCode, exchangeRate?: number): string {
  const r = rateOf(displayCurrency) || (displayCurrency === 'USD' ? 1 : exchangeRate || 0); const v = Number(usdAmount) || 0;
  return r ? amountIn(v * r, displayCurrency) : amountIn(v, 'USD');
}
export const today = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
export const daysAhead = (n: number) => new Date(Date.now() + n * 864e5 + 2 * 3600e3).toISOString().slice(0, 10);

export function getTotalStock(product: Product): number {
  return Object.values(product.branchStock || {}).reduce(
    (sum, n) => sum + (Number(n) || 0),
    0
  );
}

/** a polite WhatsApp message listing what is late, oldest first */
export function reminder(sales: Sale[], shop: string, money: (v: number) => string, c?: Contractor, one?: Sale): string {
  const now = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); const mine = sales.filter((x) => (x.balanceDue || 0) > 0 && !!x.dueDate && x.dueDate < now && (c ? x.contractorId === c.id : x.id === one?.id)).sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')); if (!mine.length) return '';
  const days = (x: Sale) => Math.round((Date.parse(now) - Date.parse(x.dueDate!)) / 864e5);
  return `https://wa.me/${normalizeWhatsAppPhone(c?.phone || one?.customerPhone)}?text=${encodeURIComponent(`Good day ${c?.contactPerson || c?.companyName || one?.customerName}\n\nThis is a friendly reminder from ${shop}. Still to be paid:\n${mine.map((x) => `• ${x.invoiceNumber}, due ${x.dueDate}, ${days(x)} days late: ${money(x.balanceDue || 0)}`).join('\n')}\nTotal: ${money(mine.reduce((n, x) => n + (x.balanceDue || 0), 0))}\n\nIf you have already paid, please send us the proof. Thank you.`)}`;
}
/** the lowest price this customer is entitled to. The database works it out the same way */
export function shopPrice(p: Product, tier?: string, qty = 1): number { const v = [p.sellingPrice]; if (tier === 'trade' && p.tradePrice) v.push(p.tradePrice); if (p.bulkQty && qty >= p.bulkQty && p.bulkPrice) v.push(p.bulkPrice); return Math.min(...v); }
/** what may still be sold: on the shelf, less what other customers have paid for */
export function getFreeStock(p: Product, branch: string): number { return Math.round((getBranchStock(p, branch) - (p.held?.[branch] || 0)) * 1000) / 1000; }
export function getBranchStock(product: Product, branch: string): number {
  return Number(product.branchStock?.[branch] || 0);
}

export function calcBoqItemEffectiveQty(item: BoqItem): number {
  const qty = Number(item.quantity) || 0;
  const waste = Number(item.wastagePct) || 0;
  return Number((qty * (1 + waste / 100)).toFixed(2));
}

export function calcBoqItemTotal(item: BoqItem): number {
  return Number(
    (calcBoqItemEffectiveQty(item) * (Number(item.unitRate) || 0)).toFixed(2)
  );
}

export function calcBoqTotals(
  sections: BoqSection[],
  contingencyPct: number,
  vatRate: number
) {
  const subtotal = Number(
    sections
      .reduce(
        (sum, sec) =>
          sum + sec.items.reduce((s, item) => s + calcBoqItemTotal(item), 0),
        0
      )
      .toFixed(2)
  );
  const contingencyAmount = Number(
    ((subtotal * (Number(contingencyPct) || 0)) / 100).toFixed(2)
  );
  const preVat = subtotal + contingencyAmount;
  const vatAmount = Number(((preVat * (Number(vatRate) || 0)) / 100).toFixed(2));
  const grandTotal = Number((preVat + vatAmount).toFixed(2));
  return { subtotal, contingencyAmount, vatAmount, grandTotal };
}

export function calcBoqMarginPct(boq: BillOfQuantities): number {
  let revenue = 0;
  let cost = 0;
  for (const sec of boq.sections) {
    for (const item of sec.items) {
      const effQty = calcBoqItemEffectiveQty(item);
      revenue += effQty * (item.unitRate || 0);
      cost += effQty * (item.costRate ?? (item.unitRate || 0) * 0.72);
    }
  }
  if (revenue <= 0) return 0;
  return Number((((revenue - cost) / revenue) * 100).toFixed(1));
}

export function isVatEnabled(settings: ShopSettings): boolean {
  return settings.vatRegistered && settings.vatRate > 0;
}

export function getActiveUnits(settings: ShopSettings): string[] {
  const configured = settings.erpConfig?.activeUnits;
  if (Array.isArray(configured) && configured.length > 0) {
    const cleaned = configured
      .map((u) => String(u).trim())
      .filter((u) => u.length > 0);
    if (cleaned.length > 0) return cleaned;
  }
  return ['bag', 'length', 'sheet', 'm³', 'm²', 'box', 'kg', 'litre', 'roll', 'each'];
}

export function formatShopRateSummary(settings: ShopSettings): string {
  const r = settings.currencies.filter((c) => c.active && c.code !== 'USD').map((c) => (settings.rates[c.code] ? `$1 = ${settings.rates[c.code]} ${c.name}` : `${c.name}: set the rate`));
  return [...r, isVatEnabled(settings) ? `VAT ${settings.vatRate}%` : 'No VAT'].join(' · ');
}
/** every name used for a category or a unit, ready for a pick-list */
export const categoriesOf = (products: Product[]) => Array.from(new Set([...DEFAULT_CATEGORIES, ...products.map((p) => p.category)])).filter(Boolean).sort();
/** the owner's bank details, if this kind of paper should show them */
export const bankLines = (s: ShopSettings, place: BankPlace) => (s.showBank[place] ? s.bankAccounts.filter((b) => b.number) : []).map((b) => [b.bank, b.branch, b.name, `Acc ${b.number}`, b.currency, b.swift && `SWIFT ${b.swift}`].filter(Boolean).join(', '));

/** Normalize Zimbabwe (+263) or international phone for WhatsApp wa.me links */
export function normalizeWhatsAppPhone(phone?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('0') ? `263${digits.slice(1)}` : digits;
}

/** what was taken off one line: a percent, or a price lowered by hand, or both. A raised price is not a discount */
export function lineOff(l: { qty: number; unitPrice: number; lineTotal: number; listPrice?: number; discountPct?: number }): { was: number; full: number; off: number; pct: number } {
  const c = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100; const was = Math.max(l.unitPrice, l.listPrice || 0); const full = c(l.qty * was); const off = Math.max(0, c(full - l.lineTotal)); return { was, full, off, pct: full > 0 ? Math.round((off / full) * 1000) / 10 : 0 };
}
const offText = (l: Parameters<typeof lineOff>[0], money: (v: number) => string) => { const o = lineOff(l); return o.off > 0 ? ` (${o.pct}% off, saved ${money(o.off)})` : ''; };
/** the two lines above the totals when anything was discounted */
export function discountRows(items: Parameters<typeof lineOff>[0][], money: (v: number) => string): [string, string][] {
  const all = items.map(lineOff); const off = Math.round(all.reduce((n, x) => n + x.off, 0) * 100) / 100; if (off <= 0) return []; const full = Math.round(all.reduce((n, x) => n + x.full, 0) * 100) / 100; return [['Before discount', money(full)], [`Discount (${Math.round((off / full) * 1000) / 10}%)`, `-${money(off)}`]];
}
export function buildSaleWhatsAppUrl(
  sale: Sale,
  settings: ShopSettings,
  displayCurrency: CurrencyCode
): string {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);
  const showVat = (sale.vatAmount || 0) > 0;
  const lines = [
    `*${settings.shopName}*`,
    settings.address,
    settings.phone,
    '',
    `*${showVat ? 'Tax Invoice' : 'Invoice'} ${sale.invoiceNumber}*`,
    `Date: ${sale.date} · Branch: ${sale.branch}`,
    `Customer: ${sale.customerName}`,
    '',
    ...sale.items.map(
      (l) => `${l.qty} ${l.unit} × ${l.name} = ${money(l.lineTotal)}${offText(l, money)}`
    ),
    '',
    ...discountRows(sale.items, money).map(([k, v]) => `${k}: ${v}`),
    `Subtotal: ${money(sale.subtotal)}`,
    showVat ? `VAT (${sale.vatRate ?? settings.vatRate}%): ${money(sale.vatAmount)}` : '',
    `*TOTAL: ${money(sale.total)}*`,
    `Payment: ${sale.paymentMethod} (${sale.status})`,
    sale.balanceDue ? `Still to pay: ${money(sale.balanceDue)}` : '',
    ...bankLines(settings, sale.balanceDue ? 'invoice' : 'receipt').map((b) => `Bank: ${b}`),
    settings.returnsPolicy ? `\n${settings.returnsPolicy}` : '',
    settings.receiptFooter || 'Thank you for your business!',
  ].filter((x) => x !== undefined && x !== null && x !== '');
  const phone = normalizeWhatsAppPhone(sale.customerPhone);
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildDocWhatsAppUrl(
  doc: TradeDocument,
  settings: ShopSettings,
  displayCurrency: CurrencyCode
): string {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);
  const label = doc.docType === 'quotation' ? 'Quotation' : 'Delivery Note';
  const lines = [
    `*${settings.shopName}*`,
    '',
    `*${label} ${doc.docNumber}*`,
    `Date: ${doc.date} · Customer: ${doc.customerName}`,
    `Site: ${doc.siteAddress}`,
    doc.driverVehicle ? `Vehicle: ${doc.driverVehicle}` : '',
    '',
    ...doc.items.map((l) =>
      doc.docType === 'quotation'
        ? `${l.qty} ${l.unit} × ${l.name} = ${money(l.lineTotal)}${offText(l, money)}`
        : `${l.qty} ${l.unit} × ${l.name}`
    ),
    ...(doc.docType === 'quotation' ? discountRows(doc.items, money).map(([k, v], i) => `${i ? '' : '\n'}${k}: ${v}`) : []),
    doc.docType === 'quotation' ? `\n*TOTAL: ${money(doc.total)}*` : '',
    ...(doc.docType === 'quotation' ? bankLines(settings, 'quote').map((b) => `Bank: ${b}`) : []),
  ].filter(Boolean);
  const phone = normalizeWhatsAppPhone(doc.customerPhone);
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

/** at or below the alert level the shop set. No level, no warning */
export const isLow = (p: Product): boolean => (!p.kind || p.kind === 'stock') && p.reorderLevel > 0 && getTotalStock(p) <= p.reorderLevel;

/** things counted one by one, as the database sees them. Anything else, such as metres or kilograms, can be sold in parts */
export const splitsByUnit = (unit: string) => !/^(each|ea|piece|pieces|pc|pcs|unit|units|item|items|box|boxes|bag|bags|set|sets|pair|pairs|pack|packs|packet|packets|sheet|sheets|tin|tins|bucket|buckets|drum|drums|bottle|bottles|tube|tubes|carton|cartons|bundle|bundles|roll|rolls|length|lengths|pallet|pallets|brick|bricks|block|blocks)$/i.test((unit || 'each').trim());
/** up to three decimals, which is the most a quantity keeps */
export const r3 = (v: number) => Math.round((v + Number.EPSILON) * 1000) / 1000;
/** why a quantity cannot be used for this item, or '' */
export const wholeOnly = (p: { split?: boolean; kind?: string } | undefined, q: number) => (p && p.split === false && p.kind !== 'service' && Number.isFinite(q) && Math.abs(q % 1) > 1e-9 ? 'Sold whole. Enter a whole number' : '');
