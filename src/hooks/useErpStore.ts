import { askFirst } from '../lib/ask';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { call, currentPerson, dropFile, isOnline, NetError, PRACTICE, RuleError, SignedOut, signOut, staff, supabase, watchNet, type Person } from '../lib/db';
import * as Q from '../lib/queue';
import { setTexts } from '../lib/text';
import { setMoneyRules } from '../utils/format';
import type { Builder, Collection, Layby,
  ActivityLog, AttendanceRecord, BankAccount, BankTransaction, BillOfQuantities, Calculator, ChartAccount, Company, Contractor, CreditNote, Draft, Employee, Expense, HqCash, JournalEntry, KeptFile, Organization, OrgInvite, OrgMember, PaymentRecord, PayRun, Product, PurchaseOrder, RecurringTemplate, ReportPlan, RoleDef, Sale, SaleItem, ShopSettings, SplitPaymentLine, StaffAdvance, StockAdjustment, StockTransfer, Supplier, TillShift, TradeDocument, VendorBill,
} from '../types';

type Rec = { id: string } & Record<string, any>;
/** everything this person may see of one company, as last heard from the server */
interface Snap { rev: number; perms: string[]; org: Record<string, any>; me: { id: string; name: string; role: string; roleName: string; maxDiscount: number; hasPin: boolean }; recs: Record<string, Rec[]>; products: Rec[]; money: Rec[]; accounts: Rec[]; from: string }
export interface Need { action: string; value: number; why: string }
export interface Asking { title: string; needs: Need[]; answer: (id: string | null) => void }
interface Me { userId: string; name?: string; email?: string; mustChange: boolean; companies: Company[]; invites: OrgInvite[]; canCreate: boolean }

const blank: Snap = { rev: 0, perms: [], org: {}, me: { id: '', name: '', role: '', roleName: '', maxDiscount: 0, hasPin: false }, recs: {}, products: [], money: [], accounts: [], from: '' };
const merge = (old: Rec[] = [], next: Rec[] = [], gone?: Set<string>) => { if (!next.length && !gone?.size) return old; const m = new Map(old.map((r) => [r.id, r])); for (const r of next) m.set(r.id, r); gone?.forEach((g) => m.delete(g)); return [...m.values()]; };
const ymd = (d = new Date()) => new Date(d.getTime() + 2 * 3600e3).toISOString().slice(0, 10);
const N = (v: unknown) => Number(v) || 0;

export function useErpStore(notify: (m: string) => void) {
  const [stage, setStage] = useState<'starting' | 'signin' | 'password' | 'company' | 'ready'>('starting');
  const [recovering, setRecovering] = useState(false);
  const [person, setPerson] = useState<Person | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [activeOrgId, setOrg] = useState('');
  const [snap, setSnap] = useState<Snap>(blank);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [online, setOnline] = useState(isOnline());
  const [queued, setQueued] = useState<Q.Waiting[]>([]);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [needTill, setNeedTill] = useState(false);
  const live = useRef({ org: '', user: '', snap: blank, busy: null as Promise<void> | null, next: null as Promise<void> | null, waiting: 0 }); live.current.snap = snap; live.current.user = person?.id || '';
  const say = useRef(notify); say.current = notify;
  const cacheKey = (o = live.current.org) => `snap:${live.current.user}:${o}`;

  // ---- hearing from the server ----
  const take = useCallback((r: any, fresh: boolean, org: string) => {
    if (live.current.org !== org) return; const old = live.current.snap; const base = fresh ? blank : old; const gone = new Set<string>(r.gone || []);
    if (!r.org) { return; }
    const recs: Record<string, Rec[]> = fresh ? {} : { ...base.recs }; for (const k of new Set([...Object.keys(r.recs), ...(gone.size ? Object.keys(recs) : [])])) recs[k] = merge(recs[k], r.recs[k], gone);
    const next: Snap = { rev: r.rev, perms: r.perms, org: r.org, me: r.me, recs, products: merge(base.products, r.products, gone), money: merge(base.money, r.money), accounts: merge(base.accounts, r.accounts), from: r.from || base.from };
    live.current.snap = next; setSnap(next); setTexts(next.org.texts, next.org.ownerName); void Q.keep(cacheKey(org), next);
  }, []);
  const refresh = useCallback((full = false): Promise<void> => {
    const org = live.current.org; if (!org || !isOnline()) return Promise.resolve(); if (live.current.busy && !full) return (live.current.next ??= live.current.busy.then(() => { live.current.next = null; return refresh(); })); // that one may have started before the change it must show
    const job = (async () => {
      try {
        const old = live.current.snap; const fresh = full || !old.rev; let r = await call('sync', { org, since: fresh ? 0 : old.rev }); let whole = fresh;
        if (!fresh && (JSON.stringify([...r.perms].sort()) !== JSON.stringify([...old.perms].sort()) || (r.org && (r.org.epoch || 0) !== (old.org.epoch || 0)))) { r = await call('sync', { org, since: 0 }); whole = true; } // rights changed, or a backup was put back: start clean, so nothing old stays behind
        take(r, whole, org);
      } catch (e) {
        if (e instanceof SignedOut) { setStage('signin'); return; }
        if (e instanceof RuleError) { if (e.code === 'BF010') { setStage('password'); return; } if (e.code === '42501') { await Q.forget(cacheKey(org)); live.current.snap = blank; setSnap(blank); await loadMe(); return; } setSyncError(e.message); }
      }
    })().finally(() => { live.current.busy = null; });
    live.current.busy = job; return job;
  }, [take]);

  const openOrg = useCallback(async (id: string) => {
    live.current.org = id; setOrg(id); live.current.snap = blank; const kept = await Q.recall<Snap>(cacheKey(id)); if (kept?.rev && live.current.org === id) { live.current.snap = kept; setSnap(kept); setTexts(kept.org.texts, kept.org.ownerName); } else setSnap(blank);
    void Q.keep(`last:${live.current.user}`, id); setStage('ready'); setQueued(await Q.waiting(id, live.current.user)); if (isOnline()) { await Q.flush(id, live.current.user); await refresh(); }
  }, [refresh]);

  const loadMe = useCallback(async () => {
    const p = await currentPerson(); setPerson(p); live.current.user = p?.id || ''; if (!p) { setMe(null); setStage('signin'); return; }
    let m: Me | undefined; try { m = await call<Me>('me'); void Q.keep(`me:${p.id}`, m); } catch (e) { if (e instanceof SignedOut) { setStage('signin'); return; } if (e instanceof RuleError && e.code !== 'BF900') { await signOut(); setSyncError(e.message); setStage('signin'); return; } m = await Q.recall<Me>(`me:${p.id}`); }
    if (!m) { setSyncError('BuildForge needs the internet the first time you sign in on this device'); setStage('signin'); return; }
    setMe(m); if (m.mustChange) { setStage('password'); return; } if (!m.companies.length) { setStage('company'); return; }
    const last = await Q.recall<string>(`last:${p.id}`); await openOrg(m.companies.find((c) => c.id === last)?.id || m.companies[0].id);
  }, [openOrg]);

  useEffect(() => { void loadMe(); if (PRACTICE) return; const { data } = supabase().auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') { setRecovering(true); setStage('password'); } if (ev === 'SIGNED_OUT') { live.current.org = ''; setSnap(blank); setStage('signin'); } }); return () => data.subscription.unsubscribe(); }, [loadMe]);
  useEffect(() => { const go = () => { const v = isOnline(); setOnline(v); if (v && live.current.org) void Q.flush(live.current.org, live.current.user).then(() => refresh()); }; const a = watchNet(go); const b = Q.watchQueue(() => { void Q.waiting(live.current.org, live.current.user).then(async (w) => { const fewer = w.length < live.current.waiting; live.current.waiting = w.length; if (fewer) await refresh(); setQueued(await Q.waiting(live.current.org, live.current.user)); }); });
    const t = window.setInterval(() => { if (document.visibilityState !== 'visible' || !live.current.org) return; void Q.flush(live.current.org, live.current.user).then(() => refresh()); }, PRACTICE ? 20000 : 10000); const v = () => { if (document.visibilityState === 'visible') void refresh(); }; document.addEventListener('visibilitychange', v); return () => { a(); b(); clearInterval(t); document.removeEventListener('visibilitychange', v); }; }, [refresh]);

  // ---- doing things ----
  const askApproval = useCallback((title: string, needs: Need[]) => new Promise<string | null>((ok) => setAsking({ title, needs, answer: (id) => { setAsking(null); ok(id); } })), []);
  const fail = useCallback((e: unknown, tell?: (m: string) => void) => {
    if (e instanceof SignedOut) { setStage('signin'); return; } if (e instanceof RuleError && e.code === 'BF010') { setStage('password'); return; }
    if (e instanceof RuleError && e.code === 'BF003') setNeedTill(true); if (e instanceof RuleError && e.code === 'BF002') void refresh();
    (tell || say.current)(e instanceof NetError ? (e.maybe ? `${e.message}. The answer did not come back, so this may already be saved. Look at the list. You can also press Save again without changing anything: it will not be saved twice.` : `${e.message}. This needs the internet, so nothing was saved.`) : (e as Error).message || 'Something went wrong. Nothing was saved');
  }, [refresh]);
  const unsure = useRef(new Map<string, string>()); // what was sent and never answered: the same thing sent again keeps its number, so it can never be saved twice
  /** one action. Asks for a PIN if the rules want one. Gives back what the server answered, or null if it was not done. */
  const act = useCallback(async (fn: string, p: Record<string, unknown> = {}): Promise<any> => {
    const same = JSON.stringify([live.current.org, fn, p]); const body: Record<string, unknown> = { org: live.current.org, clientId: unsure.current.get(same) || crypto.randomUUID(), ...p };
    for (let i = 0; i < 4; i++) try { const r = await call(fn, body); unsure.current.delete(same); await refresh(); return r ?? {}; } catch (e) {
      if (e instanceof NetError && e.maybe) unsure.current.set(same, String(body.clientId)); else unsure.current.delete(same);
      if (e instanceof RuleError && e.code === 'BF001') { const id = await askApproval('A manager needs to approve this', e.detail as Need[]); if (!id) return null; body.approvalId = id; continue; }
      if (e instanceof RuleError && e.code === 'BF005') { if (!(await askFirst(e.message, 'Save Anyway', { title: 'Please check this' }))) return null; body.sure = true; continue; } fail(e); return null; }
    return null;
  }, [askApproval, fail, refresh]);
  const ok = useCallback(async (fn: string, p: Record<string, unknown>) => (await act(fn, p)) !== null, [act]);

  // ---- the shapes the screens use ----
  const perms = useMemo(() => new Set(snap.perms), [snap.perms]); const can = useCallback((...k: string[]) => k.some((x) => perms.has(x)), [perms]);
  const settings: ShopSettings = useMemo(() => { const o = snap.org; const rates = (o.rates || {}) as Record<string, number>; const second = (o.secondaryCurrency as string) || 'ZWG'; const s = { ...o, shopName: o.name || '', address: o.address || '', phone: o.phone || '', taxNumber: o.taxNumber || '', baseCurrency: 'USD', secondaryCurrency: second, rates, exchangeRate: N(rates[second]), currencies: o.currencies || [{ code: 'USD', name: 'US dollar', symbol: '$', active: true }], methods: o.methods || [], vatRegistered: !!o.vatRegistered, vatRateSaved: N(o.vatRate), vatRate: o.vatRegistered ? N(o.vatRate) : 0, branches: o.branches?.length ? o.branches : ['Main Yard'], bankAccounts: o.bankAccounts || [], showBank: o.showBank || {}, lockDate: o.lockDate || undefined } as unknown as ShopSettings; setMoneyRules(s.rates, s.currencies); return s; }, [snap.org]);
  const list = useCallback(<T,>(k: string) => (snap.recs[k] || []) as unknown as T[], [snap.recs]);
  const money = useMemo(() => [...snap.money].sort((a, b) => String(a.accountName).localeCompare(b.accountName)) as unknown as BankAccount[], [snap.money]);
  const pending = useMemo(() => { const has = new Set([...(snap.recs.sale || []), ...(snap.recs.shift || [])].map((r) => r.id)); return queued.filter((w) => !has.has(w.id)); }, [queued, snap.recs]); // one that has just arrived is not counted twice
  const products = useMemo(() => { const off = new Map<string, number>(); for (const w of pending) if (w.fn === 'sale' && !w.problem) for (const i of w.p.items || []) { const k = `${i.productId}|${w.p.branch}`; off.set(k, (off.get(k) || 0) + N(i.qty)); for (const x of (snap.products.find((z) => z.id === i.productId)?.parts as { productId: string; qty: number }[]) || []) { const q = `${x.productId}|${w.p.branch}`; off.set(q, (off.get(q) || 0) + N(i.qty) * x.qty); } }
    const all = snap.products.map((p) => { let bs = p.branchStock as Record<string, number>; for (const b of Object.keys(bs)) { const d = off.get(`${p.id}|${b}`); if (d) bs = { ...bs, [b]: bs[b] - d }; } return { supplierName: '', ...p, costPrice: N(p.costPrice), branchStock: bs }; }) as unknown as Product[]; const by = new Map(all.map((p) => [p.id, p])); // a kit has no stock of its own: it is as many as its parts allow
    for (const k of all) if (k.kind === 'kit') { const parts = (k.parts || []).map((x) => ({ p: by.get(x.productId), qty: x.qty })); k.costPrice = Math.round(parts.reduce((n, x) => n + (x.p?.costPrice || 0) * x.qty, 0) * 10000) / 10000; k.held = {}; k.branchStock = Object.fromEntries(((snap.org.branches as string[]) || []).map((b) => [b, parts.length ? Math.min(...parts.map((x) => (x.p ? Math.floor(((x.p.branchStock[b] || 0) - (x.p.held?.[b] || 0)) / x.qty + 1e-9) : 0))) : 0])); }
    return all.sort((a, b) => a.name.localeCompare(b.name)); }, [snap.products, snap.org.branches, pending]);
  const sales = useMemo(() => [...pending.filter((w) => w.fn === 'sale' && w.show).map((w) => ({ ...w.show, id: w.id, waiting: true }) as Sale), ...list<Sale>('sale').map((s) => ({ ...s, costTotal: N(s.costTotal) }))].sort((a, b) => (b.at || b.date).localeCompare(a.at || a.date) || (b.invoiceNumber || '').localeCompare(a.invoiceNumber || '')), [list, pending]);
  const payments = list<PaymentRecord>('payment');
  const contractors = useMemo(() => list<Contractor>('contractor').map((c) => ({ ...c, payments: payments.filter((p) => p.partyId === c.id && p.direction === 'received' && p.status !== 'Cancelled').map((p) => ({ id: p.id, date: p.date, amount: p.amount, method: p.method, reference: p.reference || p.paymentNumber })) })).sort((a, b) => a.companyName.localeCompare(b.companyName)), [list, payments]);
  const shifts = useMemo(() => { const own = pending.filter((w) => w.fn === 'shift_open' && w.show).map((w) => ({ ...w.show, id: w.id, waiting: true }) as TillShift); return [...own, ...list<TillShift>('shift')]; }, [list, pending]);
  const myShift = useMemo(() => shifts.find((s) => s.status === 'Open' && (s.waiting || s.cashierId === snap.me.id)), [shifts, snap.me.id]);
  const activeOrg: Organization = useMemo(() => ({ id: activeOrgId, name: snap.org.name || '', members: (snap.org.members || []) as OrgMember[], roles: (snap.org.roles || []) as RoleDef[] }), [snap.org, activeOrgId]);

  // ---- selling ----
  interface SaleAsk { source?: string; branch: string; customerName?: string; customerPhone?: string; contractorId?: string; quoteId?: string; date?: string; items: SaleItem[]; payments: { method: string; currency: string; amount: number; rate?: number; baseUsd: number; reference?: string; builderId?: string }[]; change?: { method: string }; onCredit?: boolean; collectLater?: boolean; ownerPhone?: string; builderId?: string; total: number; subtotal: number; vatAmount: number; note?: string; clientId?: string; draftId?: string; onFail?: (why: string) => void }
  const recordSale = useCallback(async (a: SaleAsk): Promise<Sale | null> => {
    const same = JSON.stringify([live.current.org, 'sale', { ...a, onFail: undefined }]); const body: Record<string, any> = { org: live.current.org, clientId: a.clientId || unsure.current.get(same) || crypto.randomUUID(), draftId: a.draftId, source: a.source || 'till', branch: a.branch, customerName: a.customerName, customerPhone: a.customerPhone, contractorId: a.contractorId || undefined, quoteId: a.quoteId, date: a.date, onCredit: a.onCredit, collectLater: a.collectLater || undefined, ownerPhone: a.collectLater ? a.ownerPhone || undefined : undefined, builderId: a.builderId || undefined, note: a.note, expectedTotal: a.total, change: a.change, items: a.items.map((i) => ({ productId: i.productId, sku: i.sku, name: i.name, unit: i.unit, qty: i.qty, unitPrice: i.unitPrice, discountPct: i.discountPct || 0 })), payments: a.payments.map((p) => ({ method: p.method, amount: p.amount, rate: p.currency === 'USD' ? undefined : p.rate, reference: p.reference, builderId: p.builderId })) };
    const paid = a.payments.reduce((s, p) => s + p.baseUsd, 0); const show = { invoiceNumber: 'WAITING-' + String(body.clientId).slice(0, 4).toUpperCase(), date: ymd(), at: ymd() + ' ' + new Date().toTimeString().slice(0, 5), branch: a.branch, customerName: a.customerName || 'Walk-in Cash Customer', customerPhone: a.customerPhone, contractorId: a.contractorId, servedBy: live.current.snap.me.name, paymentMethod: a.onCredit ? 'Contractor Credit' : a.payments.length > 1 ? 'Split Payment' : a.payments[0]?.method || 'Cash (USD)', splitPayments: a.payments as SplitPaymentLine[], changeGivenUsd: Math.max(0, +(paid - a.total).toFixed(2)) || undefined, currency: 'USD', items: a.items, subtotal: a.subtotal, vatAmount: a.vatAmount, total: a.total, costTotal: 0, balanceDue: Math.max(0, +(a.total - paid).toFixed(2)), status: a.onCredit ? 'On Credit' : 'Paid' };
    for (let i = 0; i < 3; i++) try {
      if (body.source !== 'till') { const r = await call('sale', body); unsure.current.delete(same); await refresh(); r.warnings?.forEach((w: string) => say.current(w)); return r; }
      const r = await Q.submit(live.current.user, 'sale', body, show); if (!r.sent) { say.current('No internet. The sale is kept on this device and will send itself'); return { ...show, id: body.clientId, waiting: true } as unknown as Sale; }
      await refresh(); r.result.warnings?.forEach((w: string) => say.current(w)); return r.result;
    } catch (e) { if (e instanceof RuleError && e.code === 'BF001') { const id = await askApproval('A manager needs to approve this sale', e.detail as Need[]); if (!id) { a.onFail?.('A manager did not approve it'); return null; } body.approvalId = id; continue; } if (e instanceof RuleError && e.code === 'BF005') { if (!(await askFirst(e.message, 'Save Anyway', { title: 'Please check this' }))) return null; body.sure = true; continue; } if (e instanceof NetError && e.maybe) unsure.current.set(same, body.clientId); fail(e, a.onFail); return null; }
    return null;
  }, [askApproval, fail, refresh]);
  const voidOrReturnSale = useCallback((sale: Sale, mode: 'void' | 'return', reason: string, restock: boolean, qtys?: Record<string, number>, refundMethod?: string) => { if (sale.waiting) { say.current('This sale has not been sent yet. Wait for the internet, then try again'); return Promise.resolve(false); } return ok('sale_undo', { id: sale.id, mode, reason, restock, qtys: qtys || {}, refundMethod }); }, [ok]);
  const openShift = useCallback(async (branch: string, floats: Record<string, number>) => { try { const r = await Q.submit(live.current.user, 'shift_open', { org: live.current.org, branch, floats }, { shiftNumber: 'WAITING', branch, cashierName: live.current.snap.me.name, cashierId: live.current.snap.me.id, openedAt: ymd() + ' ' + new Date().toTimeString().slice(0, 5), openingFloatUsd: N(floats.USD), openingFloatZwg: N(floats.ZWG), floats, cashToHqUsd: 0, expectedUsd: N(floats.USD), status: 'Open' }); setNeedTill(false); if (r.sent) await refresh(); return true; } catch (e) { fail(e); return false; } }, [fail, refresh]);

  const go = useMemo(() => ({
    saveProduct: (p: Partial<Product>, id?: string): Promise<{ id?: string } | null> => act('product', { ...p, id, costPrice: perms.has('costs.view') || !id ? p.costPrice : undefined }), deleteProduct: (id: string) => ok('product_remove', { id }),
    countStock: (branch: string, entries: { productId: string; countedQty: number; systemQty?: number; reason: string }[], opening = false) => act('count', { branch, entries, ...(opening ? { opening } : {}) }),
    recordStockAdjustment: (p: Product, branch: string, countedQty: number, reason: string) => ok('count', { branch, entries: [{ productId: p.id, countedQty, reason }] }),
    transferStock: (x: { product: Product; fromBranch: string; toBranch: string; qty: number; note?: string }) => ok('transfer', { productId: x.product.id, fromBranch: x.fromBranch, toBranch: x.toBranch, qty: x.qty, note: x.note }),
    unpackBulkStock: (x: { packId: string; productId: string; branch: string; packs: number; packSize: number }) => ok('unpack', x),
    saveContractor: (c: Partial<Contractor>, id?: string) => act('contractor', { ...c, payments: undefined, id }) as Promise<Contractor | null>, saveSupplier: (s: Partial<Supplier>, id?: string) => act('supplier', { ...s, id }) as Promise<Supplier | null>, dropFile: async (id: string) => { const r = await act('file_remove', { id }); if (!r) return false; await dropFile(r.path as string).catch(() => 0); return true; },
    savePurchaseOrder: (po: Partial<PurchaseOrder>, id?: string) => act('po', { ...po, id }) as Promise<PurchaseOrder | null>, receivePurchaseOrder: (po: PurchaseOrder, qtys?: Record<string, number>, branch?: string) => act('po_receive', { id: po.id, qtys, branch }) as Promise<{ thin?: { id: string; name: string; price: number; cost: number }[] } | null>, closePurchaseOrder: (id: string, reason: string) => ok('po_close', { id, reason }),
    convertPoToBill: async (po: PurchaseOrder, x: { reference?: string; total?: number; vatAmount?: number; dueDate?: string } = {}) => ((await act('bill', { poId: po.id, ...x }))?.billNumber as string) || null,
    saveBill: (b: Record<string, unknown>) => act('bill', b) as Promise<VendorBill | null>, cancelBill: (id: string, reason: string) => ok('bill_cancel', { id, reason }),
    saveExpense: (e: Record<string, unknown>) => act('expense', e) as Promise<Expense | null>, cancelExpense: (id: string, reason: string) => ok('expense_cancel', { id, reason }),
    recordPayment: (p: Record<string, unknown>) => act('payment', p) as Promise<PaymentRecord | null>, editPayment: (id: string, x: { date?: string; amount?: number; method?: string; reference?: string; reason: string; cancel?: boolean }) => ok('payment_edit', { id, ...x }),
    saveCreditNote: (n: Partial<CreditNote>) => ok('credit', n), applyCreditNote: (n: CreditNote, documentId?: string, refundMethod?: string) => ok('credit_apply', { id: n.id, documentId, refundMethod }),
    saveTradeDocument: (d: Partial<TradeDocument>, id?: string) => act('document', { ...d, id }) as Promise<TradeDocument | null>, updateTradeDocumentStatus: (id: string, status: string) => ok('document_status', { id, status }),
    convertQuoteToInvoice: async (q: TradeDocument, contractorId?: string) => { const c = contractorId || q.contractorId || (live.current.snap.recs.contractor || []).find((x) => String(x.companyName).toLowerCase() === q.customerName.toLowerCase())?.id; if (!c) { say.current(`Add ${q.customerName} as a customer account first, or take the payment at the till`); return null; } const r = await act('sale', { source: 'quote', quoteId: q.id, contractorId: c, onCredit: true, branch: q.branch, items: q.items, payments: [] }); return (r?.invoiceNumber as string) || null; },
    saveDraft: async (d: Partial<Draft>) => ((await act('draft', d))?.id as string) || null, removeDraft: (id: string) => ok('draft_remove', { id }),
    saveBoq: (b: Partial<BillOfQuantities>, id?: string) => ok('boq', { ...b, id }), deleteBoq: (id: string) => ok('remove', { kind: 'boq', id }), saveCalculator: (x: Partial<Calculator>, id?: string) => ok('calculator', { ...x, id }), deleteCalculator: (id: string) => ok('remove', { kind: 'calculator', id }),
    approveRfqAndCreateStock: async (p: Record<string, unknown>) => ((await act('rfq', p))?.no as string) || null,
    closeShift: (id: string, x: { counted: Record<string, number>; toHq?: Record<string, number>; carriedBy?: string; note?: string }) => act('shift_close', { id, ...x }) as Promise<TillShift | null>, shiftNote: (id: string, note: string) => ok('shift_note', { id, note }), sendToHq: (x: { shiftId: string; currency: string; amount: number; carriedBy?: string }) => ok('hq_send', x), receiveAtHq: (x: { id: string; amount: number; name?: string; note?: string; signatureDataUrl?: string }) => ok('hq_receive', x),
    shiftMoney: async (id: string) => { try { return (await call('shift_view', { org: live.current.org, id })).rows || {}; } catch (e) { fail(e); return null; } },
    saveBankAccount: (a: Partial<BankAccount>, id?: string) => ok('money', { ...a, id }), setOpening: (id: string, amount: number) => ok('money_opening', { id, amount }), recordBankTransaction: (t: Record<string, unknown>) => ok('bank', t), toggleBankReconciled: (t: BankTransaction) => ok('bank_tick', { id: t.id }), revalue: () => ok('revalue', {}),
    saveEmployee: (e: Partial<Employee>, id?: string) => ok('employee', { ...e, id }), saveAttendance: (r: Partial<AttendanceRecord>) => ok('attendance', r), saveStaffAdvance: (a: Partial<StaffAdvance>) => ok('advance', a), repayStaffAdvance: (a: StaffAdvance, amount: number, method = 'Cash (USD)') => ok('advance_repay', { id: a.id, amount, method }),
    previewPayroll: async (period: string) => { try { return (await call('payroll_preview', { org: live.current.org, period })).lines as PayRun['lines']; } catch (e) { fail(e); return null; } }, runPayroll: (x: { period: string; payDate: string; paidFrom: string; paidFromBy?: Record<string, string>; expectedNet: number }) => act('payroll', x) as Promise<PayRun | null>,
    saveRecurringTemplate: (t: Partial<RecurringTemplate>, id?: string) => ok('recurring', { ...t, id }), runRecurringTemplate: (t: RecurringTemplate) => ok('recurring_run', { id: t.id, nextRunDate: t.nextRunDate }), askBackup: async (before: '' | 'restore' | 'reset' = '') => ((await act('backup_ask', { forRestore: before === 'restore', forReset: before === 'reset' }))?.id as string) || null,
    /** clears the test data, once. The documents of the cleared records are taken out of the storage afterwards */
    clearTestData: async (x: { typed: string; items: boolean; customers: boolean; vendors: boolean; staff: boolean }) => { const r = await act('reset', x); if (!r) return null; let left = 0; for (const f of (r.files as string[]) || []) await dropFile(f).catch(() => { left++; }); await refresh(true); return { ...r, left } as { was: Record<string, number>; now: Record<string, number>; left: number }; }, deleteRecurring: (id: string) => ok('remove', { kind: 'recurring', id }),
    saveJournal: (j: Record<string, unknown>) => ok('journal', j), undoJournal: (id: string, reason: string) => ok('journal_undo', { id, reason }), saveChartAccount: (a: Partial<ChartAccount>, id?: string) => ok('account', { ...a, id }), lockMonth: (date: string | null) => ok('lock', { date }),
    ask: async (fn: 'books' | 'ledger' | 'item_history' | 'find' | 'approvers' | 'backup' | 'backup_list' | 'party' | 'report' | 'report_people' | 'bell' | 'history' | 'payroll_preview' | 'staff_owing' | 'privacy' | 'download' | 'position' | 'capital' | 'open' | 'web_prices' | 'old_list' | 'old_open', p: Record<string, unknown> = {}) => { try { return await call(fn, { org: live.current.org, ...p }); } catch (e) { fail(e); return null; } },
    /** older records than this device holds, put next to the ones it has */
    look: async (kind: string, text: string) => { const org = live.current.org; try { const r = (await call('find', { org, kind, text })) as Rec[]; const s = live.current.snap; const have = new Set((s.recs[kind] || []).map((x) => x.id)); const more = r.filter((x) => !have.has(x.id)); if (more.length && live.current.org === org) { const next = { ...s, recs: { ...s.recs, [kind]: [...(s.recs[kind] || []), ...more] } }; live.current.snap = next; setSnap(next); } } catch { /* no internet: what is on this device is still searched */ } },
    setSettings: (set: Record<string, unknown>) => ok('settings', { set }), setRate: (code: string, rate: number) => ok('rate', { code, rate }), saveCurrency: (c: { code: string; name?: string; symbol?: string; active?: boolean; rate?: number }) => ok('currency', c), renameBranch: (from: string, to: string) => ok('branch_rename', { from, to }), saveTexts: (set: Record<string, string>, reset = false) => ok('texts', { set, reset }),
    saveRole: (r: Partial<RoleDef>) => ok('role', { key: r.key, name: r.name, perms: r.perms, maxDiscount: r.maxDiscount }), removeRole: (key: string) => ok('role_remove', { key }), setPin: (pin: string) => ok('pin', { pin }),
    addPerson: async (x: { name: string; email?: string; mobile?: string; role: string; password: string }) => { try { const r = await staff('add', { org: live.current.org, ...x }); await refresh(); return r as { added?: boolean; invited?: boolean }; } catch (e) { fail(e); return null; } },
    savePerson: async (m: Partial<OrgMember> & { id: string }) => { const old = ((live.current.snap.org.members || []) as OrgMember[]).find((x) => x.id === m.id); const moving = !!old?.joined && (m.email || '').trim().toLowerCase() !== (old.email || '').toLowerCase(); if (!moving) return ok('user_save', m); try { await staff('move_email', { org: live.current.org, ...m }); await refresh(); return true; } catch (e) { fail(e); return false; } },
    removePerson: (id: string) => act('user_remove', { id }) as Promise<{ kept?: boolean } | null>, resetPerson: async (id: string, password: string) => { try { await staff('reset', { org: live.current.org, id, password }); await refresh(); return true; } catch (e) { fail(e); return false; } },
    importRows: async (target: string, rows: Record<string, unknown>[], branch: string) => { let added = 0; const left: { row: number; name: string; why: string }[] = []; for (let i = 0; i < rows.length; i += 200) { const r = await act('import', { target, branch, rows: rows.slice(i, i + 200) }); if (!r) break; added += r.added; left.push(...r.left); } return { added, left }; },
    createOrganization: async (x: { name: string; address?: string; yourName?: string; phone?: string }) => { try { const r = await call('create_company', x); const m = await call<Me>('me'); setMe(m); await openOrg(r.id); return true; } catch (e) { fail(e); return false; } },
    acceptInvitation: async (i: OrgInvite) => { try { await call('accept_invite', { id: i.id }); const m = await call<Me>('me'); setMe(m); await openOrg(i.orgId); return true; } catch (e) { fail(e); return false; } },
    loadOlder: async () => { const from = new Date(new Date(live.current.snap.from || ymd()).getTime() - 365 * 864e5).toISOString().slice(0, 10); const org = live.current.org; try { take(await call('sync', { org, since: 0, from }), true, org); } catch (e) { fail(e); } },
  }), [act, fail, ok, openOrg, perms, refresh, take]);

  const leave = useCallback(async () => { const u = live.current.user; const n = (await Q.waiting(live.current.org, u)).length; if (n && !(await askFirst(`${n} sale(s) on this device have not been sent yet. They will wait here until you sign in again. Sign out?`))) return; await Q.forget(cacheKey()); await Q.forget(`me:${u}`); live.current.org = ''; live.current.snap = blank; setSnap(blank); await signOut(); setPerson(null); setMe(null); setStage('signin'); }, []);

  return {
    ...go, act, stage, recovering, passwordDone: () => { setRecovering(false); void loadMe(); }, signedIn: loadMe, person, me, userName: snap.me.name || me?.name || '', leave,
    organizations: me?.companies || [], noAccess: !!me && !me.canCreate && !me.companies.length && !me.invites.length, pendingInvites: me?.invites || [], activeOrgId, setActiveOrgId: openOrg, activeOrg, settings, my: snap.me, perms, can, currentRole: snap.me.role, loaded: snap.rev > 0, from: snap.from,
    online, queued, retryQueue: () => Q.flush(live.current.org, live.current.user, true).then(() => refresh()), discardQueued: Q.discard, syncError, setSyncError, refresh, asking, needTill, setNeedTill, myShift,
    products, sales, contractors, payments, shifts, collections: list<Collection>('collection'), laybys: list<Layby>('layby'), builders: list<Builder>('builder'), boqs: list<BillOfQuantities>('boq'), suppliers: list<Supplier>('supplier'), reportPlans: list<ReportPlan>('reportPlan'), purchaseOrders: list<PurchaseOrder>('po'), documents: list<TradeDocument>('document'), expenses: list<Expense>('expense'), drafts: list<Draft>('draft').sort((a, b) => String(b.at).localeCompare(a.at)), journals: list<JournalEntry>('journal'), stockAdjustments: list<StockAdjustment>('adjustment'), activityLogs: list<ActivityLog>('activity'), employees: list<Employee>('employee'), payRuns: list<PayRun>('payRun'), bills: list<VendorBill>('bill'), creditNotes: list<CreditNote>('creditNote'), recurringTemplates: list<RecurringTemplate>('recurring'), bankAccounts: money, bankTransactions: list<BankTransaction>('bankTx'), stockTransfers: list<StockTransfer>('stockTransfer'), chartAccounts: snap.accounts as unknown as ChartAccount[], attendance: list<AttendanceRecord>('attendance'), staffAdvances: list<StaffAdvance>('advance'), hqCash: list<HqCash>('hqCash'), files: list<KeptFile>('file'), calculators: list<Calculator>('calculator'),
    recordSale, voidOrReturnSale, openShift,
  };
}
export type Erp = ReturnType<typeof useErpStore>;
