import type {
  BillOfQuantities,
  BoqItem,
  BoqSection,
  CurrencyCode,
  Product,
  Sale,
  ShopSettings,
  TradeDocument,
} from '../types';

export function formatMoney(
  usdAmount: number,
  displayCurrency: CurrencyCode,
  exchangeRate: number
): string {
  const value =
    displayCurrency === 'ZWG' ? usdAmount * (exchangeRate || 1) : usdAmount;
  const symbol = displayCurrency === 'ZWG' ? 'ZWG ' : '$';
  return `${symbol}${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getTotalStock(product: Product): number {
  return Object.values(product.branchStock || {}).reduce(
    (sum, n) => sum + (Number(n) || 0),
    0
  );
}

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

export function generateDocNumber(prefix: string): string {
  const year = new Date().getFullYear();
  const suffix = String(Math.floor(100 + Math.random() * 900));
  return `${prefix}-${year}-${suffix}`;
}

export function isVatEnabled(settings: ShopSettings): boolean {
  return (settings.vatRegistered ?? true) && (Number(settings.vatRate) || 0) > 0;
}

export function getEffectiveVatRate(settings: ShopSettings): number {
  return isVatEnabled(settings) ? Number(settings.vatRate) : 0;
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
  const vatPart = isVatEnabled(settings) ? `VAT ${settings.vatRate}%` : 'Non-VAT';
  return `1 ${settings.baseCurrency} = ${settings.exchangeRate} ${settings.secondaryCurrency} · ${vatPart}`;
}

/** Normalize Zimbabwe (+263) or international phone for WhatsApp wa.me links (inspired by PrinceBooks) */
export function normalizeWhatsAppPhone(phone?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('0') ? `263${digits.slice(1)}` : digits;
}

export function buildSaleWhatsAppUrl(
  sale: Sale,
  settings: ShopSettings,
  displayCurrency: CurrencyCode
): string {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);
  const showVat = isVatEnabled(settings) && (sale.vatAmount || 0) > 0;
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
      (l) => `${l.qty} ${l.unit} × ${l.name} = ${money(l.lineTotal)}`
    ),
    '',
    `Subtotal: ${money(sale.subtotal)}`,
    showVat ? `VAT (${settings.vatRate}%): ${money(sale.vatAmount)}` : '',
    `*TOTAL: ${money(sale.total)}*`,
    `Payment: ${sale.paymentMethod} (${sale.status})`,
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
        ? `${l.qty} ${l.unit} × ${l.name} = ${money(l.lineTotal)}`
        : `${l.qty} ${l.unit} × ${l.name}`
    ),
    doc.docType === 'quotation' ? `\n*TOTAL: ${money(doc.total)}*` : '',
  ].filter(Boolean);
  const phone = normalizeWhatsAppPhone(doc.customerPhone);
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
}
