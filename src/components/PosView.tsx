import { Pic } from '../screens/Pics';
import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Layers,
  Minus,
  FilePen,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { Draft, PaymentMethod, Product, Sale, SaleItem, SplitPaymentLine, TradeDocument } from '../types';
import {
  amountIn,
  currencyName,
  getFreeStock,
  discountRows,
  r3,
  shopPrice,
  wholeOnly,
} from '../utils/format';
import { call, NetError } from '../lib/db';
import { DraftsButton, linesOf } from '../screens/Drafts';
import { useErp } from '../lib/erp';
import { opens, useList } from './Kit';
import { useFind } from './Find';
import { CustomerPick } from './Pick';
import { siftItems, theItem } from '../lib/find';
import { NewLayby } from '../screens/Yard';
import { CustomItem, OpenTill, SaleDone, SaleReceipt, TillBar } from '../screens/Till';
import { RowTools, SaleEdit } from '../screens/Edits';
import { askFirst } from '../lib/ask';

interface HeldCart {
  id: string;
  customerName: string;
  contractorId: string;
  items: SaleItem[];
  total: number;
  heldAt: string;
  quoteId?: string; later?: boolean; ownerPhone?: string; builderId?: string; paymentMethod?: PaymentMethod;
}

const SaveError: React.FC<{ why: string }> = ({ why }) => <div className="save-error" role="alert"><b>Not saved. Nothing was cleared.</b><span>{why}</span></div>;
const cents = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export const PosView: React.FC<{ initialCart?: SaleItem[]; quote?: { id: string; customerName: string; contractorId?: string; branch: string }; onClearInitialCart?: () => void; receiptsOnly?: boolean }> = ({ initialCart, quote, onClearInitialCart, receiptsOnly }) => {
  const { store, s: settings, can, money, notify: onNotify, displayCurrency, go, open } = useErp();
  const { products, sales, contractors, myShift } = store;
  const methods = settings.methods.filter((m) => m.active !== false && (m.currency === 'USD' || settings.rates[m.currency] > 0));
  const label = (n: string) => (n === 'Cash (ZWG)' ? 'Cash (ZiG)' : n);

  const [branch, setBranch] = useState(myShift?.branch || quote?.branch || settings.branches[0]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [catalogDrawerOpen, setCatalogDrawerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState('');
  const [drawerCat, setDrawerCat] = useState('All');
  const cartKey = `bf-cart:${store.activeOrgId}:${store.my.id}`; const [kept] = useState<{ cart?: SaleItem[]; quoteId?: string; draftId?: string; customerName?: string; contractorId?: string }>(() => { if (receiptsOnly || initialCart) return {}; try { return JSON.parse(localStorage.getItem(cartKey) || '{}'); } catch { return {}; } });
  const [rawCart, setCart] = useState<SaleItem[]>(() => initialCart || kept.cart || []);
  const heldKey = `bf-held:${store.activeOrgId}:${store.my.id}`;
  const [heldCarts, setHeld] = useState<HeldCart[]>(() => { try { return JSON.parse(localStorage.getItem(heldKey) || '[]'); } catch { return []; } });
  const setHeldCarts = (f: HeldCart[] | ((p: HeldCart[]) => HeldCart[])) => setHeld((p) => { const n = typeof f === 'function' ? f(p) : f; try { localStorage.setItem(heldKey, JSON.stringify(n)); } catch { /* fine */ } return n; });
  const [quoteId, setQuoteId] = useState<string | undefined>(kept.quoteId); const [draftId, setDraftId] = useState<string | undefined>(kept.draftId); const [keeping, setKeeping] = useState(false);
  const [floatOpen, setFloatOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [refundBy, setRefundBy] = useState('Cash (USD)');
  const [changeBy, setChangeBy] = useState('Cash (USD)');
  const [customerName, setCustomerName] = useState(kept.customerName || 'Walk-in Cash Customer');
  const [contractorId, setContractorId] = useState(kept.contractorId || '');
  const tier = contractors.find((c) => c.id === contractorId)?.priceTier;
  // trade and bulk prices follow the customer and the quantity, unless someone typed a price
  const cart = useMemo(() => rawCart.map((x) => { const p = x.auto ? products.find((y) => y.id === x.productId) : undefined; if (!p) return x; const u = shopPrice(p, tier, x.qty); return { ...x, unitPrice: u, lineTotal: cents(x.qty * u * (1 - (x.discountPct || 0) / 100)) }; }), [rawCart, products, tier]);
  const [later, setLater] = useState(false); const [ownerPhone, setOwnerPhone] = useState(''); const [builderId, setBuilderId] = useState(''); const [laybyOpen, setLaybyOpen] = useState(false); const builders = store.builders.filter((b) => b.active !== false); const builder = builders.find((b) => b.id === builderId);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash (USD)');
  const [submitting, setSubmitting] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null); const [printIt, setPrintIt] = useState(false);
  const [done, setDone] = useState<Sale | null>(null); // the short message after a sale
  const [saveError, setSaveError] = useState(''); // why the last try was not saved. Nothing on the till is cleared
  const searchBox = useRef<HTMLInputElement>(null); const sending = useRef(false); const lastTry = useRef({ what: '', id: '' });
  const toSearch = () => setTimeout(() => { const e = searchBox.current; if (!e) return; e.focus({ preventScroll: true }); const top = e.getBoundingClientRect().top; if (top < 90 || top > window.innerHeight - 80) e.scrollIntoView({ block: 'center' }); }, 60);

  // Split Payment & Exact Change Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [splitParts, setSplitParts] = useState<SplitPaymentLine[]>([]);
  const [payWay, setPayWay] = useState('Cash (USD)');
  const [payAmt, setPayAmt] = useState('');
  const [payRef, setPayRef] = useState('');

  // Returns & Voids Modal
  const [returnTarget, setReturnTarget] = useState<Sale | null>(null); const [editSale, setEditSale] = useState<Sale | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('');
  const [restockOnReturn, setRestockOnReturn] = useState(true);

  const maxDiscountPct = store.my.maxDiscount;
  React.useEffect(() => { if (!receiptsOnly) try { localStorage.setItem(cartKey, JSON.stringify({ cart, quoteId, draftId, customerName, contractorId })); } catch { /* full or private */ } }, [cart, quoteId, draftId, customerName, contractorId]); // eslint-disable-line
  const short = (x: SaleItem) => { const p = products.find((y) => y.id === x.productId); return p && (!p.kind || p.kind === 'stock' || p.kind === 'kit') && x.qty > getFreeStock(p, branch) ? getFreeStock(p, branch) : null; };

  React.useEffect(() => { if (myShift) setBranch(myShift.branch); }, [myShift?.id]); // eslint-disable-line
  React.useEffect(() => {
    if (initialCart && initialCart.length > 0) {
      setCart(initialCart);
      setQuoteId(quote?.id); setDraftId(undefined);
      if (quote) { setCustomerName(quote.customerName); setContractorId(quote.contractorId || ''); if (!myShift) setBranch(quote.branch); }
      onClearInitialCart?.();
    }
  }, [initialCart]); // eslint-disable-line

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['All', ...Array.from(set)];
  }, [products]);

  // Rank products by sales frequency (transactions + qty sold) so top 20 frequent items show on till
  const rankedProducts = useMemo(() => {
    const scoreMap = new Map<string, number>();
    for (const s of sales) {
      if (s.status === 'Void') continue;
      for (const it of s.items) {
        scoreMap.set(
          it.productId,
          (scoreMap.get(it.productId) || 0) + 10 + Math.min(it.qty, 50)
        );
      }
    }
    return [...products].sort((a, b) => {
      const diff = (scoreMap.get(b.id) || 0) - (scoreMap.get(a.id) || 0);
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    });
  }, [products, sales]);

  const top20Ids = useMemo(
    () => new Set(rankedProducts.slice(0, 20).map((p) => p.id)),
    [rankedProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim();
    const list = siftItems(rankedProducts.filter((p) => categoryFilter === 'All' || p.category === categoryFilter), q);
    // Show only top 20 frequently used items by default; full search still finds any SKU/barcode
    if (!q && categoryFilter === 'All') {
      return list.slice(0, 20);
    }
    return list;
  }, [rankedProducts, search, categoryFilter]);

  const hiddenCount = Math.max(0, rankedProducts.length - 20);

  const drawerProducts = useMemo(() => {
    const q = drawerSearch.trim();
    return siftItems(rankedProducts.filter((p) => (drawerCat === 'All' || p.category === drawerCat) && (q || !top20Ids.has(p.id) || rankedProducts.length <= 20)), q);
  }, [rankedProducts, drawerSearch, drawerCat, top20Ids]);

  const recalcLine = (item: SaleItem, qty: number, disc: number): SaleItem => ({
    ...item,
    qty,
    discountPct: disc,
    lineTotal: cents(qty * item.unitPrice * (1 - disc / 100)),
  });

  const addToCart = (prod: Product) => {
    if (prod.kind !== 'service' && prod.kind !== 'deposit') { const left = getFreeStock(prod, branch) - (cart.find((x) => x.productId === prod.id)?.qty || 0); if (left <= 0) onNotify(`${prod.name}: the system shows none left at ${branch}. Check the shelf.${prod.held?.[branch] ? ` ${prod.held[branch]} there are already paid for.` : ''}`); }
    setCart((prev) => {
      const existing = prev.find((x) => x.productId === prod.id);
      if (existing) {
        return prev.map((x) =>
          x.productId === prod.id
            ? recalcLine(x, x.qty + 1, x.discountPct || 0)
            : x
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          category: prod.category,
          unit: prod.unit,
          qty: 1,
          discountPct: 0,
          kind: prod.kind,
          auto: true,
          unitPrice: prod.sellingPrice,
          costPrice: 0,
          lineTotal: prod.sellingPrice,
        },
      ];
    });
  };

  const updateCartQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((x) => x.productId !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((x) =>
        x.productId === productId
          ? recalcLine(x, qty, x.discountPct || 0)
          : x
      )
    );
  };

  const updateCartDiscount = (productId: string, rawDisc: number) => {
    const disc = Math.max(0, Math.min(100, rawDisc));
    if (disc > maxDiscountPct) onNotify(`Above your limit of ${maxDiscountPct}%. A manager will be asked for a PIN.`);
    setCart((prev) =>
      prev.map((x) =>
        x.productId === productId ? recalcLine(x, x.qty, disc) : x
      )
    );
  };

  const updateCartPrice = (productId: string, price: number) => setCart((prev) => prev.map((x) => (x.productId === productId ? recalcLine({ ...x, auto: false, unitPrice: Math.max(0, price) }, x.qty, x.discountPct || 0) : x)));

  const subtotal = useMemo(
    () => Number(cart.reduce((s, x) => s + x.lineTotal, 0).toFixed(2)),
    [cart]
  );
  const vatFree = (x: SaleItem) => x.kind === 'deposit' || !!products.find((p) => p.id === x.productId)?.vatExempt;
  const vatAmount = cents((cart.filter((x) => !vatFree(x)).reduce((n, x) => n + x.lineTotal, 0) * settings.vatRate) / 100);
  const total = cents(subtotal + vatAmount);

  const selectedContractor = contractors.find((c) => c.id === contractorId);

  /** everything back to the start, ready for the next customer */
  const resetTill = () => {
    setCart([]); setQuoteId(undefined); setDraftId(undefined); setContractorId(''); setCustomerName('Walk-in Cash Customer'); setPaymentMethod('Cash (USD)'); setLater(false); setOwnerPhone(''); setBuilderId('');
    setPayModalOpen(false); setSplitParts([]); setPayWay('Cash (USD)'); setPayAmt(''); setPayRef(''); setChangeBy('Cash (USD)'); setSaveError(''); setSearch(''); setCategoryFilter('All'); setCatalogDrawerOpen(false); setDrawerSearch(''); setDrawerCat('All'); lastTry.current = { what: '', id: '' }; toSearch();
  };
  React.useEffect(() => { if (!receiptsOnly && window.matchMedia('(pointer: fine)').matches) toSearch(); }, []); // eslint-disable-line
  React.useEffect(() => { setSaveError(''); }, [rawCart, contractorId, paymentMethod, payModalOpen]); // it was about the sale as it stood then

  /** the unfinished sale goes to the server as a draft, so it can be finished on any till. Without internet it waits on this device */
  const saveDraft = async (then?: () => void) => {
    if (cart.length === 0 || keeping) return; setKeeping(true); const at = new Date(); const party = selectedContractor?.companyName || (customerName.trim() === 'Walk-in Cash Customer' ? '' : customerName.trim());
    const form = { cart, customerName, contractorId, quoteId, later, ownerPhone, builderId, paymentMethod, branch };
    try { await call('draft', { org: store.activeOrgId, id: draftId, type: 'sale', party, note: party ? undefined : 'Walk-in customer', total, lines: cart.length, branch, form }); resetTill(); void store.refresh(); onNotify('Draft saved. You can serve the next customer.'); then?.(); } catch (e) {
      if (!(e instanceof NetError)) { onNotify((e as Error).message); return; }
      setHeldCarts((prev) => [...prev, { id: `hold-${Date.now()}`, customerName, contractorId, items: cart, total, heldAt: `${at.toISOString().slice(0, 10)} ${at.toTimeString().slice(0, 5)}`, quoteId, later, ownerPhone, builderId, paymentMethod }]); resetTill(); onNotify('No internet, so the draft is kept on this device.'); then?.();
    } finally { setKeeping(false); }
  };
  const here: Draft[] = heldCarts.map((h) => ({ id: h.id, type: 'sale', party: h.customerName, total: h.total, lines: h.items.length, by: store.my.name, at: h.heldAt, form: { cart: h.items, customerName: h.customerName, contractorId: h.contractorId, quoteId: h.quoteId, later: h.later, ownerPhone: h.ownerPhone, builderId: h.builderId, paymentMethod: h.paymentMethod } }));
  const putBack = (d: Draft) => {
    const f = d.form; const local = heldCarts.some((h) => h.id === d.id); setCart(linesOf<SaleItem>(f.cart, products, onNotify)); const known = contractors.some((c) => c.id === f.contractorId); setContractorId(known ? f.contractorId : ''); setCustomerName(f.customerName || 'Walk-in Cash Customer'); setQuoteId(f.quoteId || undefined); setLater(!!f.later); setOwnerPhone(f.ownerPhone || ''); setBuilderId(f.builderId || ''); setPaymentMethod(f.paymentMethod || 'Cash (USD)'); if (f.branch && !myShift && settings.branches.includes(f.branch)) setBranch(f.branch);
    setDraftId(local ? undefined : d.id); if (local) setHeldCarts((l) => l.filter((h) => h.id !== d.id)); setSaveError(''); onNotify(`Draft opened${d.party ? ` for ${d.party}` : ''}. Check the prices, then take the payment.`);
  };
  const resume = (d: Draft) => { if (d.id === draftId) return; if (cart.length) void saveDraft(() => putBack(d)); else putBack(d); }; // what is on the till now is kept first

  const executeFinalizeSale = async (parts: SplitPaymentLine[], onCredit: boolean) => {
    if (cart.length === 0 || sending.current) return;
    if (onCredit && !selectedContractor) { onNotify('Choose the customer account first.'); return; }
    sending.current = true; setSubmitting(true); setSaveError('');
    try {
      const ask = { branch, draftId, customerName: selectedContractor?.companyName || customerName.trim() || 'Walk-in Cash Customer', customerPhone: selectedContractor?.phone, contractorId: selectedContractor?.id, quoteId, items: cart, payments: parts.map((p) => ({ ...p, rate: p.currency === 'USD' ? 1 : settings.rates[p.currency] })), change: { method: changeBy }, collectLater: later, ownerPhone, builderId, onCredit, subtotal, vatAmount, total };
      const what = JSON.stringify(ask); if (lastTry.current.what !== what) lastTry.current = { what, id: crypto.randomUUID() }; // the same sale tried again keeps its key, so it can never be saved twice
      const saved = await store.recordSale({ ...ask, clientId: lastTry.current.id, onFail: setSaveError });
      if (saved) { setDone(saved); resetTill(); }
    } finally { sending.current = false; setSubmitting(false); }
  };

  const curOf = (m: string) => methods.find((x) => x.name === m)?.currency || 'USD';
  const kindOf = (m: string) => m === 'Builder rebate' ? 'rebate' : methods.find((x) => x.name === m)?.type || 'cash';
  const inCur = (usd: number, cur: string) => (cur === 'USD' ? usd : cents(usd * (settings.rates[cur] || 0)));
  const handleCheckoutClick = () => {
    if (cart.length === 0) { onNotify('Add at least one item.'); return; }
    if (paymentMethod === 'Contractor Credit') { void executeFinalizeSale([], true); return; }
    if (kindOf(paymentMethod) === 'cash' && !myShift && settings.requireShift !== false) { setFloatOpen(true); return; }
    setSplitParts([]); setPayWay(paymentMethod); setPayAmt(inCur(total, curOf(paymentMethod)).toFixed(2)); setPayRef(''); setChangeBy('Cash (USD)'); setPayModalOpen(true);
  };

  const paidSoFarUsd = cents(splitParts.reduce((n, p) => n + p.baseUsd, 0));
  const remainingUsd = Math.max(0, cents(total - paidSoFarUsd));
  const payCur = curOf(payWay);
  const isOther = payCur !== 'USD';
  const currentDueInCurrency = inCur(remainingUsd, payCur);
  const enteredNum = Number(payAmt) || 0;
  const enteredUsd = isOther ? (Math.abs(enteredNum - currentDueInCurrency) < 0.005 ? remainingUsd : cents(enteredNum / (settings.rates[payCur] || 1))) : cents(enteredNum);
  const changeUsd = Math.max(0, cents(enteredUsd - remainingUsd));
  const part = (): SplitPaymentLine => ({ method: payWay, currency: payCur, amount: enteredNum, baseUsd: enteredUsd, reference: payRef.trim() || undefined, builderId: payWay === 'Builder rebate' ? builderId : undefined });

  const addSplitPart = () => {
    if (enteredNum <= 0) return;
    if (enteredUsd >= remainingUsd) { onNotify('That covers all of it. Press Confirm payment.'); return; }
    if (kindOf(payWay) === 'cash' && !myShift && settings.requireShift !== false) { setFloatOpen(true); return; }
    setSplitParts((prev) => [...prev, part()]); const left = cents(remainingUsd - enteredUsd); setPayAmt(inCur(left, payCur).toFixed(2)); setPayRef('');
  };

  const confirmSplitPayment = (restOnCredit = false) => {
    if (!restOnCredit && enteredUsd + 0.005 < remainingUsd) { onNotify('Not enough yet. Take this as part of the payment, then add the rest.'); return; }
    if (changeUsd > 0 && kindOf(payWay) !== 'cash') { onNotify('Only cash can be more than the total.'); return; }
    void executeFinalizeSale(enteredNum > 0 ? [...splitParts, part()] : splitParts, restOnCredit);
  };

  const handleGenerateDeliveryNote = async (sale: Sale) => {
    const made = await store.saveTradeDocument({
      docType: 'delivery_note',
      saleId: sale.id,
      invoiceRef: sale.invoiceNumber,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone,
      siteAddress:
        contractors.find((c) => c.id === sale.contractorId)?.activeSite || '',
      branch: sale.branch,
      
      status: 'Pending Dispatch',
      items: sale.items.map((it) => ({
        productId: it.productId,
        sku: it.sku,
        name: it.name,
        unit: it.unit,
        qty: it.qty,
        unitPrice: it.unitPrice,
        lineTotal: it.lineTotal,
      })),
    } as Partial<TradeDocument>);
    if (made) onNotify(`Delivery note ${made.docNumber} made. It is under Quotes.`);
  };

  const handleProcessReturnOrVoid = async (mode: 'return' | 'void') => {
    if (!returnTarget) return;
    if (!returnReason.trim()) {
      onNotify('Write the reason first.');
      return;
    }
    if (mode === 'void' && !(await askFirst(`Everything on ${returnTarget.invoiceNumber}, ${money(returnTarget.total)} to ${returnTarget.customerName}, is undone: the sale leaves the books, the money is given back${restockOnReturn ? ' and the goods go back into stock' : ''}. The record stays, marked as cancelled. This cannot be undone.`, 'Cancel Sale', { title: `Cancel ${returnTarget.invoiceNumber}?`, danger: true, no: 'Go Back' }))) return;
    const ok = await store.voidOrReturnSale(returnTarget, mode, returnReason, restockOnReturn, returnQtys, refundBy);
    if (ok) {
      setReturnTarget(null);
      setReturnReason('');
      setReturnQtys({});
      onNotify(
        mode === 'void'
          ? `${returnTarget.invoiceNumber} cancelled.`
          : `Saved return on ${returnTarget.invoiceNumber}.`
      );
    }
  };

  const [cartSeen, setCartSeen] = useState(false); React.useEffect(() => { const el = document.getElementById('till-cart'); if (!el) return; const o = new IntersectionObserver(([e]) => setCartSeen(e.intersectionRatio > 0.25), { threshold: [0, 0.25, 0.5] }); o.observe(el); return () => o.disconnect(); }, []);
  const F = useFind(sales, { kind: 'sale', no: (s) => s.invoiceNumber, words: (s) => [s.customerName, s.customerPhone, s.servedBy, ...s.items.flatMap((i) => [i.name, i.sku])], hint: 'Number, customer, phone or item' }); const L = useList(F.rows, (s) => s.date); const shownSales = L.rows;
  return (
    <div>
      {!receiptsOnly && <TillBar onOpen={() => setFloatOpen(true)} />}
      {!receiptsOnly && <div className="pos-layout">
        {/* Left: Product Catalog */}
        <div className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-header">
            <div className="toolbar" style={{ width: '100%' }}>
              <div className="search-wrap">
                <Search size={15} />
                <input
                  ref={searchBox}
                  className="input"
                  aria-label="Find an item"
                  placeholder="Name, item number, or scan a barcode"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    const q = search.trim(); const hit = theItem(products, q) || (filteredProducts.length === 1 ? filteredProducts[0] : undefined);
                    if (q && hit) { addToCart(hit); setSearch(''); } else if (q) onNotify(filteredProducts.length ? `${filteredProducts.length} items match “${q}”. Pick one below.` : `No record found for “${q}”`);
                  }}
                />
              </div>
              <select
                className="select"
                style={{ width: 170 }}
                value={branch}
                disabled={!!myShift}
                title={myShift ? 'Your till is open at this branch' : undefined}
                onChange={(e) => setBranch(e.target.value)}
              >
                {settings.branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
              <select
                className="select"
                style={{ width: 185 }}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCatalogDrawerOpen(true)}
                style={{ whiteSpace: 'nowrap' }}
              >
                <Layers size={14} />{' '}
                {hiddenCount > 0
                  ? `More Products (+${hiddenCount})`
                  : `All Products Drawer (${products.length})`}
              </button>
            </div>
          </div>

          <div className="panel-body">
            {!search.trim() && categoryFilter === 'All' && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  marginBottom: 10,
                }}
              >
                <span>
                  Showing <strong>Top {Math.min(20, rankedProducts.length)}</strong> most frequently sold items
                  {hiddenCount > 0
                    ? ` (${hiddenCount} other items in drawer)`
                    : ''}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setCatalogDrawerOpen(true)}
                  style={{ fontSize: 12, padding: '2px 8px' }}
                >
                  Open Product Drawer →
                </button>
              </div>
            )}
            <div className="pos-catalog-grid">
              {filteredProducts.map((p) => {
                const avail = getFreeStock(p, branch);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="pos-item-card"
                    onClick={() => addToCart(p)}
                  >
                    <Pic p={p} quiet />
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 6,
                        }}
                      >
                        <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {p.sku}
                        </span>
                        <span
                          className={`badge ${
                            p.kind === 'service' || p.kind === 'deposit'
                              ? 'badge-neutral'
                              : avail <= 0
                              ? 'badge-danger'
                              : avail <= p.reorderLevel / 2
                                ? 'badge-warning'
                                : 'badge-success'
                          } mono`}
                        >
                          {p.kind === 'service' || p.kind === 'deposit' ? '—' : `${avail} ${p.unit}`}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>
                        {p.name}
                      </div>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                        paddingTop: 6,
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      <span className="mono" style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--accent)' }}>
                        {money(shopPrice(p, tier))}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        per {p.unit}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Active Cart & Checkout */}
        <div id="till-cart" className="panel" style={{ marginBottom: 0, position: 'sticky', top: 82 }}>
          <div className="panel-header">
            <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShoppingCart size={16} color="#d45d1e" />
              Counter Cart ({cart.length})
            </h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <DraftsButton small type="sale" here={here} dropHere={(id) => setHeldCarts((l) => l.filter((h) => h.id !== id))} onResume={resume} />
              {cart.length > 0 && <button type="button" className="btn btn-sm" disabled={keeping || submitting} title="Keep this sale and finish it later. It gets no number yet" onClick={() => void saveDraft()}><FilePen size={13} /> {keeping ? 'Saving…' : 'Save Draft'}</button>}
              {cart.length > 0 && (
                <button
                  className="btn btn-sm btn-danger-ghost"
                  onClick={resetTill}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="panel-body">
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>Contractor Account</label>
                <CustomerPick balance value={contractorId} blank="Walk-in / Cash Customer" onPick={(c) => { setContractorId(c?.id || ''); setCustomerName(c?.companyName || 'Walk-in Cash Customer'); }} />
              </div>
              <div className="field">
                <label>Payment Method</label>
                <select
                  className="select"
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                >
                  {methods.map((m) => <option key={m.name} value={m.name}>{label(m.name)}</option>)}
                  {can('sales.credit') && <option value="Contractor Credit">On account (credit)</option>}
                </select>
              </div>
            </div>

            {!contractorId && (
              <div className="field" style={{ marginBottom: 14 }}>
                <label>Customer / Site Reference</label>
                <input
                  className="input"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
            )}

            {cart.length === 0 ? (
              <div className="empty-state" style={{ padding: '26px 12px' }}>
                <p style={{ margin: 0 }}>Click materials on the left to build an invoice.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 300, overflowY: 'auto', marginBottom: 14 }}>
                {cart.map((item) => (
                  <div
                    key={item.productId}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      paddingBottom: 9,
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{item.name}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {products.find((p) => p.id === item.productId)?.openPrice || can('sales.price') ? <>$<input className="input mono num" type="number" min={0} step="0.01" aria-label={`Price of ${item.name}`} style={{ width: 74, padding: '2px 5px', fontSize: 12 }} value={item.unitPrice} onChange={(e) => updateCartPrice(item.productId, Number(e.target.value))} /></> : money(item.unitPrice)} / {item.unit}
                          {item.discountPct ? ` · ${item.discountPct}% off` : ''}
                        </div>
                      </div>
                      {short(item) !== null && <span className="badge badge-warning">{short(item)} in stock</span>}
                      <strong className="mono" style={{ fontSize: 13 }}>
                        {money(item.lineTotal)}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Disc %</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          className="input mono num"
                          style={{ width: 52, padding: '3px 5px', fontSize: 12 }}
                          value={item.discountPct || 0}
                          onChange={(e) =>
                            updateCartDiscount(item.productId, Number(e.target.value))
                          }
                        />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '4px 6px' }}
                          onClick={() => updateCartQty(item.productId, item.qty - 1)}
                        >
                          <Minus size={12} />
                        </button>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label={`Quantity of ${item.name}`}
                          className="input mono num"
                          style={{ width: 56, padding: '4px 6px' }}
                          defaultValue={item.qty}
                          key={item.qty}
                          onBlur={(e) => { const v = r3(Number(e.target.value)); const p = products.find((y) => y.id === item.productId); const why = wholeOnly(p, v); if (why) { onNotify(`${item.name}: ${why.charAt(0).toLowerCase()}${why.slice(1)}. If you do sell part of one, tick “Can be sold in parts” on the item.`); e.target.value = String(item.qty); return; } if (v !== item.qty) updateCartQty(item.productId, v); }}
                          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                        />
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '4px 6px' }}
                          onClick={() => updateCartQty(item.productId, item.qty + 1)}
                        >
                          <Plus size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-ghost"
                          style={{ padding: '4px 6px' }}
                          onClick={() => updateCartQty(item.productId, 0)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div
              style={{
                borderTop: '2px solid var(--border-strong)',
                paddingTop: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: 13.5,
              }}
            >
              {discountRows(cart.map((x) => { const p = products.find((y) => y.id === x.productId); return { ...x, listPrice: p && !p.openPrice ? shopPrice(p, tier, x.qty) : undefined }; }), money).map(([k, v]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between' }}><span>{k}</span><span className="mono">{v}</span></div>)}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span>
                <span className="mono">{money(subtotal)}</span>
              </div>
              {settings.vatRate > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>VAT ({settings.vatRate}%)</span>
                <span className="mono">{money(vatAmount)}</span>
              </div>}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                <span>Total Due</span>
                <span className="mono" style={{ color: 'var(--accent)' }}>
                  {money(total)}
                </span>
              </div>
              <div className="mono" style={{ fontSize: 11.5, textAlign: 'right', color: 'var(--text-muted)' }}>
                {settings.currencies.filter((c) => c.active && c.code !== 'USD' && settings.rates[c.code]).map((c) => amountIn(total * settings.rates[c.code], c.code)).join('  ·  ')}
              </div>
            </div>

            <button type="button" className="btn btn-sm" style={{ marginTop: 10 }} onClick={() => setCustomOpen(true)}><Plus size={12} /> Something not in the list</button>
            {cart.length > 0 && <div className="till-extras">
              <label className="tick-line"><input type="checkbox" checked={later} onChange={(e) => setLater(e.target.checked)} /> Customer collects later</label>
              {later && <input className="input" type="tel" aria-label="WhatsApp number of the owner" placeholder="Owner's WhatsApp number, if abroad (optional)" value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} />}
              {builders.length > 0 && <select className="select" aria-label="Builder" value={builderId} onChange={(e) => setBuilderId(e.target.value)}><option value="">No builder</option>{builders.map((b) => <option key={b.id} value={b.id}>Sent by {b.name}</option>)}</select>}
              {can('layby') && <button type="button" className="btn btn-sm" disabled={!store.online} onClick={() => setLaybyOpen(true)}>Lay-by: pay bit by bit</button>}
            </div>}
            {saveError && !payModalOpen && <SaveError why={saveError} />}
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: 10, padding: '11px 16px' }}
              disabled={submitting || cart.length === 0}
              onClick={handleCheckoutClick}
            >
              <CheckCircle2 size={16} />
              {submitting
                ? 'Saving...'
                : saveError && !payModalOpen ? 'Try Again'
                : paymentMethod === 'Contractor Credit'
                  ? `Put on Account · ${money(total)}`
                  : `Take Payment · ${money(total)}`}
            </button>
          </div>
        </div>
      </div>}

      {/* Recent Invoices Table */}
      <div className="panel" style={{ marginTop: 18 }}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Recent sales</h2>
            <p className="panel-subtitle">Print or send a receipt, make a delivery note, or take goods back</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, padding: '10px 16px', flexWrap: 'wrap' }}>{F.box}{L.dates}</div>
        {F.none(L.kept.length, null, L.any)}
        <div className="table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Date</th>
                <th>Branch</th>
                <th>Customer</th>
                <th>Payment</th>
                <th className="num">Total</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {shownSales
                .map((s) => (
                  <tr key={s.id} {...opens(() => open('sale', s.id))}>
                    <td className="mono">
                      <b>{s.invoiceNumber}</b>
                    </td>
                    <td className="mono">{s.date}</td>
                    <td>{s.branch}</td>
                    <td style={{ fontWeight: 500 }}>
                      {s.customerName}
                      {s.voidReason && (
                        <div style={{ fontSize: 11, color: 'var(--danger)' }}>
                          Reason: {s.voidReason}
                        </div>
                      )}
                    </td>
                    <td>{s.paymentMethod === 'Contractor Credit' ? 'On account' : label(s.paymentMethod)}{s.waiting && <div style={{ fontSize: 11, color: 'var(--warning)' }}>Waiting to send</div>}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {money(s.total)}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          s.status === 'Paid'
                            ? 'badge-success'
                            : s.status === 'Void' || s.status === 'Returned'
                              ? 'badge-danger'
                              : 'badge-warning'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-sm"
                          onClick={() => setReceiptSale(s)}
                        >
                          <Printer size={13} /> Invoice
                        </button>
                        {s.status !== 'Void' && !s.waiting && can('delivery.edit') && (
                          <button
                            className="btn btn-sm"
                            onClick={() => handleGenerateDeliveryNote(s)}
                          >
                            <Truck size={13} /> DN
                          </button>
                        )}
                        {!['Void', 'Returned'].includes(s.status) && !s.waiting && (
                          <button
                            className="btn btn-sm btn-danger-ghost"
                            onClick={() => {
                              setRefundBy(s.contractorId && s.paymentMethod === 'Contractor Credit' ? 'On account' : 'Cash (USD)');
                              setReturnTarget(s);
                              setReturnQtys({});
                              setReturnReason('');
                              setRestockOnReturn(true);
                            }}
                          >
                            <RotateCcw size={13} /> Return or Cancel
                          </button>
                        )}
                        {!s.waiting && receiptsOnly && <RowTools id={s.id} no={s.invoiceNumber} onEdit={can('records.edit') && !['Void', 'Returned'].includes(s.status) ? () => setEditSale(s) : undefined} />}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>{L.pages}
      </div>

      {laybyOpen && <NewLayby items={cart} branch={branch} contractorId={contractorId || undefined} total={total} onClose={(l) => { setLaybyOpen(false); if (l) { resetTill(); onNotify(`${l.laybyNumber} opened. The goods are kept aside.`); go('laybys'); } }} />}
      {/* Split Payment & Change Calculator Modal */}
      {payModalOpen && (
        <div className="modal-backdrop" onClick={() => !submitting && setPayModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Take payment</h3>
              <button className="btn btn-sm" disabled={submitting} onClick={() => setPayModalOpen(false)}>
                Close
              </button>
            </div>
            <div className="modal-body">
              <div
                style={{
                  background: 'var(--bg-surface-alt)',
                  border: '1px solid var(--border)',
                  borderRadius: 9,
                  padding: 14,
                  marginBottom: 14,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Remaining Balance Due</div>
                  <div className="mono" style={{ fontSize: 22, fontWeight: 800 }}>
                    ${remainingUsd.toFixed(2)}
                  </div>
                </div>
                <div className="mono" style={{ textAlign: 'right', fontWeight: 700, color: 'var(--accent)' }}>
                  {settings.currencies.filter((c) => c.active && c.code !== 'USD' && settings.rates[c.code]).map((c) => <div key={c.code}>{amountIn(remainingUsd * settings.rates[c.code], c.code)} <small style={{ color: 'var(--text-muted)' }}>@ {settings.rates[c.code]}</small></div>)}
                </div>
              </div>

              {splitParts.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Part Payments Added:</div>
                  {splitParts.map((sp, i) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 13,
                        padding: '6px 10px',
                        background: 'var(--success-soft)',
                        borderRadius: 6,
                        marginBottom: 5,
                      }}
                    >
                      <span>{label(sp.method)} {sp.reference ? `(${sp.reference})` : ''}</span>
                      <strong className="mono">
                        ${sp.baseUsd.toFixed(2)} {sp.currency !== 'USD' ? `(${amountIn(sp.amount, sp.currency)})` : ''} <button type="button" className="btn btn-sm" aria-label="Remove this part" onClick={() => setSplitParts((p) => p.filter((_, x) => x !== i))}><X size={11} /></button>
                      </strong>
                    </div>
                  ))}
                </div>
              )}

              <div className="form-grid" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label>Payment Method</label>
                  <select
                    className="select"
                    value={payWay}
                    onChange={(e) => {
                      setPayWay(e.target.value); setPayAmt((e.target.value === 'Builder rebate' ? Math.min(remainingUsd, builder?.balance || 0) : inCur(remainingUsd, curOf(e.target.value))).toFixed(2));
                    }}
                  >
                    {methods.map((m) => <option key={m.name} value={m.name}>{label(m.name)}</option>)}
                    {builder && builder.balance > 0 && store.online && <option value="Builder rebate">Rebate of {builder.name} ({money(builder.balance)})</option>}
                  </select>
                </div>
                <div className="field">
                  <label>Amount handed over ({currencyName(payCur)})</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className="input mono"
                    value={payAmt}
                    onChange={(e) => setPayAmt(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setPayAmt(currentDueInCurrency.toFixed(2))}
                >
                  Exact ({currentDueInCurrency.toFixed(2)})
                </button>
                {!isOther && kindOf(payWay) === 'cash' &&
                  [10, 20, 50, 100, 200]
                    .filter((x) => x > remainingUsd)
                    .slice(0, 3)
                    .map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setPayAmt(String(n))}
                      >
                        ${n}
                      </button>
                    ))}
              </div>

              {changeUsd > 0 && (
                <div
                  style={{
                    background: 'var(--warning-soft)',
                    color: 'var(--warning)',
                    padding: '10px 14px',
                    borderRadius: 8,
                    fontWeight: 700,
                    marginBottom: 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>Change to Give Back:</span>
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="mono">{amountIn(inCur(changeUsd, curOf(changeBy)), curOf(changeBy))}</span><select className="select" aria-label="Give change in" style={{ width: 'auto' }} value={changeBy} onChange={(e) => setChangeBy(e.target.value)}>{methods.filter((m) => m.type === 'cash').map((m) => <option key={m.name} value={m.name}>{label(m.name)}</option>)}</select></span>
                </div>
              )}

              {kindOf(payWay) !== 'cash' && (
                <div className="field" style={{ marginBottom: 12 }}>
                  <label>SMS / Bank Slip Reference (Optional)</label>
                  <input
                    className="input mono"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                  />
                </div>
              )}

              <button type="button" className="btn btn-sm" onClick={addSplitPart}>
                Take as Part Payment & Pay Rest Another Way
              </button>
              {selectedContractor && can('sales.credit') && enteredUsd < remainingUsd && <button type="button" className="btn btn-sm" style={{ marginLeft: 6 }} disabled={submitting} onClick={() => confirmSplitPayment(true)}>Take this, rest on account</button>}
            </div>
            {saveError && <div style={{ padding: '0 18px' }}><SaveError why={saveError} /></div>}
            <div className="modal-footer">
              <button className="btn" disabled={submitting} onClick={() => setPayModalOpen(false)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={submitting}
                onClick={() => confirmSplitPayment()}
              >
                {submitting ? 'Saving...' : saveError ? 'Try Again' : 'Confirm Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Returns & Voids Modal */}
      {editSale && <SaleEdit sale={editSale} onClose={() => setEditSale(null)} />}
      {returnTarget && (
        <div className="modal-backdrop" onClick={() => setReturnTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>
                Take goods back or cancel {returnTarget.invoiceNumber}
              </h3>
              <button className="btn btn-sm" onClick={() => setReturnTarget(null)}>
                Close
              </button>
            </div>
            <div className="modal-body">
              <table className="erp-table" style={{ border: '1px solid var(--border)', marginBottom: 14 }}>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Sold</th>
                    <th className="num">Return Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {returnTarget.items.map((it) => {
                    const maxLeft = Math.max(0, it.qty - (it.returnedQty || 0));
                    return (
                      <tr key={it.productId}>
                        <td>{it.name}</td>
                        <td className="num">
                          {it.qty} {it.unit}
                        </td>
                        <td className="num" style={{ width: 100 }}>
                          <input
                            type="number"
                            min={0}
                            max={maxLeft}
                            className="input mono num"
                            value={returnQtys[it.productId] || 0}
                            onChange={(e) =>
                              setReturnQtys((prev) => ({
                                ...prev,
                                [it.productId]: Number(e.target.value),
                              }))
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="field" style={{ marginBottom: 12 }}>
                <label>Reason (Required for Audit Trail)</label>
                <input
                  className="input"
                  placeholder="e.g., Customer returned unused lengths / wrong invoice"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                />
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={restockOnReturn}
                  onChange={(e) => setRestockOnReturn(e.target.checked)}
                />
                Good to sell again (put items back into {returnTarget.branch} stock)
              </label>
            </div>
            <div style={{ padding: '0 20px 12px' }}><label className="field"><span className="field-name">Give the money back by</span><select className="select" value={refundBy} onChange={(e) => setRefundBy(e.target.value)}>{returnTarget.contractorId && <option value="On account">Credit on their account</option>}{methods.map((m) => <option key={m.name} value={m.name}>{label(m.name)}</option>)}</select><small className="field-hint">Anything they still owe on this sale is taken off first</small></label></div>
            <div className="modal-footer">
              <button
                className="btn btn-danger-ghost"
                onClick={() => handleProcessReturnOrVoid('void')}
              >
                Cancel Whole Sale
              </button>
              <button
                className="btn btn-primary"
                onClick={() => handleProcessReturnOrVoid('return')}
              >
                Save Return
              </button>
            </div>
          </div>
        </div>
      )}

      {!receiptsOnly && cart.length > 0 && !payModalOpen && !cartSeen && <button type="button" className="till-jump no-print" onClick={() => document.getElementById('till-cart')?.scrollIntoView({ behavior: 'smooth' })}><span>Cart ({cart.length})</span><span className="mono">{money(total)}</span></button>}
      {done && !receiptSale && <SaleDone key={done.id} sale={done} onPrint={() => { setPrintIt(true); setReceiptSale(done); setDone(null); }} onClose={() => { setDone(null); toSearch(); }} />}
      {receiptSale && <SaleReceipt sale={receiptSale} printNow={printIt} onClose={() => { setReceiptSale(null); setPrintIt(false); if (!receiptsOnly) toSearch(); }} />}
      {floatOpen && <OpenTill branch={branch} onClose={() => setFloatOpen(false)} />}
      {customOpen && <CustomItem onClose={() => setCustomOpen(false)} onAdd={(x) => setCart((c) => [...c, x])} />}

      {/* Slide-Over Product Catalog Drawer (Items outside Top 20) */}
      {catalogDrawerOpen && (
        <div
          className="modal-backdrop no-print"
          style={{ justifyContent: 'flex-end', padding: 0 }}
          onClick={() => setCatalogDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(520px, 95vw)',
              height: '100vh',
              background: 'var(--bg-card)',
              borderLeft: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '-12px 0 36px rgba(0,0,0,0.28)',
            }}
          >
            <div
              className="modal-header"
              style={{
                borderBottom: '1px solid var(--border)',
                padding: '14px 18px',
              }}
            >
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Layers size={16} color="#d45d1e" />
                  {hiddenCount > 0
                    ? `More Products (${hiddenCount} outside Top 20)`
                    : `Full Product Catalog (${products.length})`}
                </h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Tap any item to add directly to the counter cart ({branch})
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setCatalogDrawerOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                padding: '12px 18px',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                gap: 8,
              }}
            >
              <div className="search-wrap" style={{ flex: 1 }}>
                <Search size={14} />
                <input
                  className="input"
                  placeholder="Name, item number or barcode"
                  value={drawerSearch}
                  onChange={(e) => setDrawerSearch(e.target.value)}
                />
              </div>
              <select
                className="select"
                style={{ width: 165 }}
                value={drawerCat}
                onChange={(e) => setDrawerCat(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
              {drawerProducts.length === 0 ? (
                <div className="empty-state" style={{ padding: 32 }}>
                  <h3>No additional items match</h3>
                  <p>Try clearing the search or category filter to browse all stock.</p>
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                    gap: 10,
                  }}
                >
                  {drawerProducts.map((p) => {
                    const avail = getFreeStock(p, branch);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className="pos-item-card"
                        onClick={() => {
                          addToCart(p);
                          onNotify(`Added ${p.name} to cart.`);
                        }}
                      >
                    <Pic p={p} quiet />
                        <div>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginBottom: 5,
                            }}
                          >
                            <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {p.sku}
                            </span>
                            <span
                              className={`badge ${
                                p.kind === 'service' || p.kind === 'deposit'
                                  ? 'badge-neutral'
                                  : avail <= 0
                                  ? 'badge-danger'
                                  : avail <= p.reorderLevel / 2
                                    ? 'badge-warning'
                                    : 'badge-success'
                              } mono`}
                            >
                              {p.kind === 'service' || p.kind === 'deposit' ? '—' : `${avail} ${p.unit}`}
                            </span>
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>
                            {p.name}
                          </div>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'baseline',
                            paddingTop: 6,
                            borderTop: '1px solid var(--border)',
                          }}
                        >
                          <span className="mono" style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent)' }}>
                            {money(shopPrice(p, tier))}
                          </span>
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            per {p.unit}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
