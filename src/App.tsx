import { mayLeave } from './lib/unsaved';
import { askFirst } from './lib/ask';
import { BackupWarning } from './components/BackupWarning';
import React, { useEffect, useState } from 'react';
import { Archive,
  ArrowRightLeft, Banknote, BarChart3, BookOpen, Building2, Calculator, CalendarCheck, Camera, ChevronDown, ChevronRight, ClipboardCheck, ClipboardList, Hammer, Landmark, LogOut, Menu, Package, Palette, PiggyBank, Plus, Scale, Settings, ShieldCheck, ShoppingBag, ShoppingCart, Sliders, Tags, Truck, Type, UserCheck, UserPlus, Users, Wallet, WifiOff, X,
  DatabaseBackup,
} from 'lucide-react';
import { useErpStore } from './hooks/useErpStore';
import { ErpContext } from './lib/erp';
import { isPretending, PRACTICE, practiceTools, pretendOffline } from './lib/db';
import { PosView } from './components/PosView';
import { InventoryView } from './components/InventoryView';
import { ContractorsView } from './components/ContractorsView';
import { CashUpsView } from './components/CashUpsView';
import { Empty } from './components/Kit';
import { Gate } from './screens/Gate';
import { Approve } from './screens/Approve';
import { MyLogin } from './screens/People';
import { PointToEdit, Texts } from './screens/Texts';
import { OpenTill } from './screens/Till';
import { Bell } from './screens/Reports';
import { Opened } from './screens/Open';
import { DownloadButton, type Module } from './screens/Download';
import { Collections, Laybys } from './screens/Yard';
import type { BillOfQuantities, CurrencyCode, NavTab, SaleItem, TradeDocument } from './types';
import { calcBoqItemEffectiveQty, formatShopRateSummary, isLow } from './utils/format';
import { applyBrandColor, applyTab, applyUiCustomisation, loadDevicePrefs } from './utils/theme';

/** the till, stock and customers open at once. The rest is fetched when first opened, so the app starts quickly on a slow line */
const page = <P,>(f: () => Promise<React.ComponentType<P>>) => React.lazy(() => f().then((x) => ({ default: x })).catch(() => ({ default: (() => <Empty title="This screen could not be loaded">Check the internet, then open it again.</Empty>) as unknown as React.ComponentType<P> })));
const InsightsView = page(() => import('./components/InsightsView').then((m) => m.InsightsView));
const BooksView = page(() => import('./components/BooksView').then((m) => m.BooksView));
const BoqView = page(() => import('./components/BoqView').then((m) => m.BoqView));
const StockTakeView = page(() => import('./components/StockTakeView').then((m) => m.StockTakeView));
const ProcurementView = page(() => import('./components/ProcurementView').then((m) => m.ProcurementView));
const DocumentsView = page(() => import('./components/DocumentsView').then((m) => m.DocumentsView));
const PayrollView = page(() => import('./components/PayrollView').then((m) => m.PayrollView));
const SalesLedgerView = page(() => import('./components/SalesLedgerView').then((m) => m.SalesLedgerView));
const PurchasesLedgerView = page(() => import('./components/PurchasesLedgerView').then((m) => m.PurchasesLedgerView));
const Old = page(() => import('./screens/Old').then((m) => m.Old));
const BankingView = page(() => import('./components/BankingView').then((m) => m.BankingView));
const RfqMatcherView = page(() => import('./components/RfqMatcherView').then((m) => m.RfqMatcherView));
const StaffHubView = page(() => import('./components/StaffHubView').then((m) => m.StaffHubView));
const SystemHubView = page(() => import('./components/SystemHubView').then((m) => m.SystemHubView));
const MigrationView = page(() => import('./components/MigrationView').then((m) => m.MigrationView));
const PositionView = page(() => import('./screens/Position').then((m) => m.PositionView));
const CapitalView = page(() => import('./screens/Capital').then((m) => m.CapitalView));
const Backups = page(() => import('./screens/Backups').then((m) => m.Backups));
const SettingsView = page(() => import('./components/SettingsView').then((m) => m.SettingsView));
const CalculatorView = page(() => import('./screens/Calculator').then((m) => m.CalculatorView));
const PoUpload = page(() => import('./screens/PoUpload').then((m) => m.PoUpload));
const PriceList = page(() => import('./screens/Prices').then((m) => m.PriceList));
const Builders = page(() => import('./screens/Prices').then((m) => m.Builders));

const PAGE_TITLES: Record<NavTab, string> = {
  pos: 'Point of Sale',
  inventory: 'Inventory',
  customers: 'Customers',
  collections: 'Goods to Collect',
  laybys: 'Lay-bys',
  builders: 'Builders & Rebates',
  prices: 'Prices',
  quotes: 'Quotes & Delivery Notes',
  invoices: 'Invoices',
  sales_receipts: 'Sales Receipts',
  recurring_invoices: 'Recurring Invoices',
  payments_received: 'Payments Received',
  credit_notes: 'Credit Notes',
  vendors: 'Vendors',
  expenses: 'Expenses',
  recurring_expenses: 'Recurring Expenses',
  purchase_orders: 'Purchase Orders',
  bills: 'Bills',
  recurring_bills: 'Recurring Bills',
  payments_made: 'Payments Made',
  vendor_credits: 'Vendor Credits',
  banking: 'Banking & Cash Accounts',
  boq: 'Bill of Quantities',
  calculator: 'Material Calculator',
  po_upload: 'Purchase Order From a Document',
  stock_take: 'Stock Take',
  texts: 'Words and Menu Names',
  rfq_matcher: 'Quote From a List',
  cashups: 'Till Cash-Ups',
  staff: 'Staff',
  daily_register: 'Daily Register',
  advances_loans: 'Advances & Loans',
  payroll: 'Payroll',
  books: 'Reports & Books',
  insights: 'Overview',
  position: 'Financial Position',
  capital: 'Assets, Loans & Owner', old: 'Old Records',
  active_modules: 'Active Modules',
  settings: 'Settings',
  customisation: 'Customisation',
  users_roles: 'Users & Roles',
  audit_backup: 'Activity Log',
  backups: 'Backups',
  migration: 'Import Data',
};

/** what lets a person open each screen. One is enough */
const NEED: Partial<Record<NavTab, string[]>> = {
  pos: ['sales.till'], inventory: ['stock.view'], stock_take: ['stock.count'], customers: ['customers.view'], collections: ['sales.collect'], laybys: ['layby'], builders: ['customers.view'], prices: ['stock.view'], quotes: ['quotes.view'], invoices: ['sales.invoice', 'pay_in.add', 'sales.view_all'], sales_receipts: ['sales.till', 'sales.view_all'], recurring_invoices: ['recurring.edit'], payments_received: ['pay_in.add', 'records.edit'], credit_notes: ['credit.customer'],
  vendors: ['suppliers.view'], expenses: ['expenses.view', 'expenses.add'], recurring_expenses: ['recurring.edit'], purchase_orders: ['po.view'], po_upload: ['po.edit'], bills: ['bills.view'], recurring_bills: ['recurring.edit'], payments_made: ['pay_out.add', 'records.edit'], vendor_credits: ['credit.supplier'],
  banking: ['bank.view'], cashups: ['sales.till', 'cash.all', 'cash.hq'], boq: ['boq.view'], calculator: ['calc.use', 'calc.setup'], rfq_matcher: ['quotes.edit', 'boq.edit'], staff: ['staff.view', 'staff.edit'], daily_register: ['staff.attendance'], advances_loans: ['staff.advances'], payroll: ['payroll.view', 'payroll.run'], capital: ['capital.edit'], books: ['books.view'], insights: ['books.view', 'sales.view_all'], old: ['old.view'],
  active_modules: ['settings.edit'], customisation: ['branding.edit', 'settings.edit'], texts: ['texts.edit'], users_roles: ['users.edit', 'roles.edit'], audit_backup: ['audit.view'], migration: ['import'], settings: ['settings.edit', 'rates.edit', 'month.lock', 'branding.edit'],
};
/** which module each screen belongs to, for switching modules off */
const MODULE: Partial<Record<NavTab, string>> = { inventory: 'inventory', stock_take: 'inventory', prices: 'inventory', customers: 'sales', collections: 'sales', laybys: 'sales', builders: 'sales', quotes: 'sales', invoices: 'sales', sales_receipts: 'sales', recurring_invoices: 'sales', payments_received: 'sales', credit_notes: 'sales', vendors: 'purchases', expenses: 'purchases', recurring_expenses: 'purchases', purchase_orders: 'purchases', po_upload: 'purchases', bills: 'purchases', recurring_bills: 'purchases', payments_made: 'purchases', vendor_credits: 'purchases', boq: 'boq', calculator: 'boq', rfq_matcher: 'boq', banking: 'banking', staff: 'staff_payroll', daily_register: 'staff_payroll', advances_loans: 'staff_payroll', payroll: 'staff_payroll', books: 'accounting', insights: 'accounting', position: 'accounting', capital: 'accounting' };

/** the parts of the business that have a report to download */
const REPORT_ON: Record<string, Module | undefined> = { sales: 'sales', purchases: 'purchases', staff_payroll: 'staff' };

const SALES_MENU: { id: NavTab; label: string }[] = [
  { id: 'customers', label: 'Customers' },
  { id: 'quotes', label: 'Quotes' },
  { id: 'invoices', label: 'Invoices' },
  { id: 'collections', label: 'Goods to Collect' },
  { id: 'laybys', label: 'Lay-bys' },
  { id: 'sales_receipts', label: 'Sales Receipts' },
  { id: 'recurring_invoices', label: 'Recurring Invoices' },
  { id: 'payments_received', label: 'Payments Received' },
  { id: 'credit_notes', label: 'Credit Notes' },
  { id: 'builders', label: 'Builders & Rebates' },
];

const PURCHASES_MENU: { id: NavTab; label: string }[] = [
  { id: 'vendors', label: 'Vendors' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'recurring_expenses', label: 'Recurring Expenses' },
  { id: 'purchase_orders', label: 'Purchase Orders' },
  { id: 'bills', label: 'Bills' },
  { id: 'recurring_bills', label: 'Recurring Bills' },
  { id: 'payments_made', label: 'Payments Made' },
  { id: 'vendor_credits', label: 'Vendor Credits' },
];

const OTHER_MENU: { heading: string; items: { id: NavTab; label: string; icon: React.ReactNode }[] }[] = [
  { heading: 'Estimating', items: [{ id: 'calculator', label: 'Material Calculator', icon: <Calculator size={16} /> }, { id: 'boq', label: 'Bill of Quantities', icon: <ClipboardList size={16} /> }, { id: 'rfq_matcher', label: 'Quote From a List', icon: <Camera size={16} /> }] },
  { heading: 'Banking & Cash', items: [{ id: 'banking', label: 'Banking', icon: <Landmark size={16} /> }, { id: 'cashups', label: 'Till Cash-Ups', icon: <Wallet size={16} /> }] },
  { heading: 'Staff & Payroll', items: [{ id: 'staff', label: 'Staff', icon: <UserPlus size={16} /> }, { id: 'daily_register', label: 'Daily Register', icon: <CalendarCheck size={16} /> }, { id: 'advances_loans', label: 'Advances & Loans', icon: <PiggyBank size={16} /> }, { id: 'payroll', label: 'Payroll', icon: <Banknote size={16} /> }] },
  { heading: 'Accounting & Reports', items: [{ id: 'books', label: 'Reports & Books', icon: <BookOpen size={16} /> }, { id: 'position', label: 'Financial Position', icon: <Scale size={16} /> }, { id: 'capital', label: 'Assets, Loans & Owner', icon: <Truck size={16} /> }, { id: 'insights', label: 'Overview', icon: <BarChart3 size={16} /> }, { id: 'old', label: 'Old Records', icon: <Archive size={16} /> }] },
  { heading: 'System', items: [{ id: 'settings', label: 'Settings', icon: <Settings size={16} /> }, { id: 'users_roles', label: 'Users & Roles', icon: <Users size={16} /> }, { id: 'customisation', label: 'Customisation', icon: <Palette size={16} /> }, { id: 'texts', label: 'Words & Menu Names', icon: <Type size={16} /> }, { id: 'active_modules', label: 'Active Modules', icon: <Sliders size={16} /> }, { id: 'audit_backup', label: 'Activity Log', icon: <ShieldCheck size={16} /> }, { id: 'backups', label: 'Backups', icon: <DatabaseBackup size={16} /> }, { id: 'migration', label: 'Import Data', icon: <ArrowRightLeft size={16} /> }] },
];

export const App: React.FC = () => {
  const [toast, setToast] = useState<string | null>(null);
  const notify = (msg: string) => { if (!msg) return; setToast(msg); window.setTimeout(() => setToast((p) => (p === msg ? null : p)), Math.min(9000, 3000 + msg.length * 45)); };
  const store = useErpStore(notify);
  const [activeTab, setActiveTab] = useState<NavTab>('pos');
  const [salesOpen, setSalesOpen] = useState(true);
  const [purchasesOpen, setPurchasesOpen] = useState(true);
  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>('USD');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cart, setCart] = useState<SaleItem[] | undefined>();
  const [quote, setQuote] = useState<{ id: string; customerName: string; contractorId?: string; branch: string } | undefined>();
  const [mine, setMine] = useState(false);
  const [point, setPoint] = useState(false);
  const [seen, setSeen] = useState<{ kind: string; id: string }[]>([]); const open = (kind: string, id: string) => setSeen((l) => { const i = l.findIndex((x) => x.id === id); return i >= 0 ? l.slice(0, i + 1) : [...l, { kind, id }]; }); // the records opened one from another, so that Back works
  const { settings: s, can } = store;

  const may = (t: NavTab) => t === 'backups' ? store.currentRole === 'owner' : (t === 'position' ? store.currentRole === 'owner' : can(...(NEED[t] || []))) && (!MODULE[t] || s.activeModules?.[MODULE[t]!] !== false);
  const selectTab = async (id: NavTab) => { if (id !== activeTab && !(await mayLeave())) return; setSeen([]); setActiveTab(id); setMobileMenuOpen(false); window.scrollTo(0, 0); };
  useEffect(() => { if (store.loaded) { applyBrandColor(s.brandColor || '#d45d1e'); applyUiCustomisation(s, loadDevicePrefs()); } }, [store.loaded, s.brandColor, s.erpConfig]); // eslint-disable-line
  useEffect(() => { applyTab(s.shopName, s.faviconDataUrl, store.stage === 'ready' ? PAGE_TITLES[activeTab] : undefined); }, [s.shopName, s.faviconDataUrl, activeTab, store.stage, s.texts]);
  useEffect(() => { if (store.loaded && !may(activeTab)) { const first = (['pos', 'insights', 'inventory', 'purchase_orders', 'invoices', 'books', 'cashups', 'boq', 'staff', 'settings'] as NavTab[]).find(may); if (first) setActiveTab(first); } }, [store.loaded, store.perms, store.activeOrgId]); // eslint-disable-line

  if (store.stage !== 'ready') return <><Gate store={store} key={store.stage} />{toast && <div className="toast" role="status">{toast}</div>}</>;

  const lowStockCount = store.products.filter(isLow).length; const webWait = store.products.filter((p) => p.webWait).length;
  const toTill = (items: SaleItem[]) => { const m = new Map<string, SaleItem>(); for (const i of items) { const o = m.get(i.productId); m.set(i.productId, o ? { ...o, qty: o.qty + i.qty, lineTotal: Math.round((o.qty + i.qty) * o.unitPrice * 100) / 100 } : i); } setQuote(undefined); setCart([...m.values()]); void selectTab('pos'); };
  const handleSendBoqToPos = (boq: BillOfQuantities) => toTill(boq.sections.flatMap((sec) => sec.items.map((it) => { const p = store.products.find((x) => x.id === it.productId); const qty = Math.ceil(calcBoqItemEffectiveQty(it)); return { productId: p?.id || it.id, sku: p?.sku || 'BOQ-ITEM', name: p?.name || it.description, category: p?.category || 'Other', unit: it.unit, qty, discountPct: 0, unitPrice: it.unitRate, costPrice: 0, lineTotal: Math.round(qty * it.unitRate * 100) / 100, auto: !!p && it.unitRate === p.sellingPrice, kind: p?.kind || (p ? 'stock' : 'free') }; })));
  const handleLoadQuoteToPos = (d: TradeDocument) => { setQuote({ id: d.id, customerName: d.customerName, contractorId: d.contractorId, branch: d.branch }); setCart(d.items.map((it) => ({ productId: it.productId || it.name, sku: it.sku || '', name: it.name, category: '', unit: it.unit, qty: it.qty, discountPct: it.discountPct || 0, unitPrice: it.unitPrice, costPrice: 0, lineTotal: it.lineTotal, kind: store.products.find((p) => p.id === it.productId)?.kind }))); void selectTab('pos'); };
  const menu = (items: { id: NavTab; label: string }[]) => items.filter((i) => may(i.id)).map((item) => <button key={item.id} type="button" className={`nav-subitem ${activeTab === item.id ? 'active-pill' : ''}`} onClick={() => void selectTab(item.id)}><span>{item.label}</span>{item.id === 'quotes' && (s.web?.waiting || 0) > 0 && <span className="nav-badge" title="New online orders">{s.web!.waiting}</span>}</button>);
  const main = (id: NavTab, icon: React.ReactNode, label: string, badge = 0) => may(id) && <button type="button" className={`nav-item ${activeTab === id ? 'active-pill' : ''}`} onClick={() => void selectTab(id)}>{icon}<span>{label}</span>{badge > 0 && <span className="nav-badge">{badge}</span>}</button>;
  const stuck = store.queued.filter((q) => q.problem);

  return (
    <ErpContext.Provider value={{ store, displayCurrency, notify, go: (t) => void selectTab(t), open }}>
    <div className="erp-shell">
      <aside className={`erp-sidebar ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="brand-header">
          {s.logoDataUrl ? <img src={s.logoDataUrl} alt="" className="brand-logo" /> : <div className="brand-mark"><Hammer size={19} /></div>}
          <div style={{ minWidth: 0 }}><div className="brand-title" title={s.shopName}>{s.shopName || 'BuildForge'}</div>{!s.logoDataUrl && <div className="brand-sub">BuildForge</div>}</div>
        </div>
        {store.organizations.length > 1 && <div style={{ padding: '10px 14px 4px' }}><label style={{ fontSize: 11, color: '#c3ced8', display: 'block', marginBottom: 4 }}><Building2 size={11} /> Company</label><select className="side-select" aria-label="Company" value={store.activeOrgId} onChange={(e) => void store.setActiveOrgId(e.target.value)}>{store.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>}
        <nav className="sidebar-nav">
          {main('pos', <ShoppingCart size={16} />, 'Point of Sale (Till)')}
          {main('inventory', <Package size={16} />, 'Inventory', lowStockCount)}
          {main('stock_take', <ClipboardCheck size={16} />, 'Stock Take')}
          {main('prices', <Tags size={16} />, 'Prices', can('stock.price') ? webWait : 0)}
          {SALES_MENU.some((i) => may(i.id)) && <button type="button" className="nav-group-toggle" aria-expanded={salesOpen} onClick={() => setSalesOpen((v) => !v)}>{salesOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<ShoppingCart size={15} /><span>Sales</span></button>}
          {salesOpen && <div className="nav-submenu">{menu(SALES_MENU)}</div>}
          {PURCHASES_MENU.some((i) => may(i.id)) && <button type="button" className="nav-group-toggle" aria-expanded={purchasesOpen} onClick={() => setPurchasesOpen((v) => !v)}>{purchasesOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<ShoppingBag size={15} /><span>Purchases</span></button>}
          {purchasesOpen && <div className="nav-submenu">{menu(PURCHASES_MENU)}</div>}
          {OTHER_MENU.filter((g) => g.items.some((i) => may(i.id))).map((g) => <React.Fragment key={g.items[0].id}><div className="nav-section-label">{g.heading}</div>{g.items.map((i) => <React.Fragment key={i.id}>{main(i.id, i.icon, i.label)}</React.Fragment>)}</React.Fragment>)}
        </nav>
        <div className="sidebar-footer"><div className="mono" style={{ fontSize: 11 }}>{formatShopRateSummary(s)}</div></div>
      </aside>

      {mobileMenuOpen && <button type="button" className="nav-scrim" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)} />}
      <div className="erp-main">
        <header className="erp-topbar">
          <div className="topbar-left"><button type="button" className="mobile-menu-btn" onClick={() => setMobileMenuOpen((v) => !v)} aria-label="Menu">{mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}</button><div className="page-title-block"><h1>{PAGE_TITLES[activeTab]}</h1></div></div>
          <div className="topbar-right">
            {activeTab !== 'pos' && may('pos') && <button type="button" className="btn btn-primary btn-sm hide-phone" onClick={() => void selectTab('pos')}><Plus size={13} /> Sale</button>}
            <div className="currency-switch" title="Show money in">{s.currencies.filter((c) => c.active && (c.code === 'USD' || s.rates[c.code])).map((c) => <button key={c.code} type="button" aria-pressed={displayCurrency === c.code} className={`currency-btn ${displayCurrency === c.code ? 'active' : ''}`} onClick={() => setDisplayCurrency(c.code)}>{c.code === 'USD' ? 'US$' : c.name}</button>)}</div>
            {PRACTICE && <select className="select" aria-label="Practise as" style={{ width: 'auto' }} value={store.person?.id} onChange={(e) => { practiceTools().become(e.target.value); void store.signedIn(); }}>{practiceTools().PEOPLE.map((p) => <option key={p.id} value={p.id}>{p.name}, {p.role}</option>)}{!practiceTools().PEOPLE.some((p) => p.id === store.person?.id) && <option value={store.person?.id}>{store.userName}</option>}</select>}
            {store.loaded && <Bell />}
            <button type="button" className="btn btn-sm" onClick={() => setMine(true)}><UserCheck size={13} /> {store.userName || 'Me'}</button>
            <button type="button" className="btn btn-sm" onClick={() => void store.leave()} aria-label="Sign out"><LogOut size={13} /></button>
          </div>
        </header>

        {PRACTICE && <div className="preview-banner no-print"><span><b>Practice company.</b> Made-up people and figures, kept only in this browser. The rules are the real ones.</span><span style={{ display: 'flex', gap: 8 }}><button className="btn btn-sm" onClick={() => { pretendOffline(!isPretending()); }}>{store.online ? 'Pretend the internet is off' : 'Turn the internet back on'}</button><button className="btn btn-sm" onClick={() => void askFirst('Everything you tried in this practice copy is cleared.', 'Start Again', { title: 'Start the practice company again?', danger: true }).then((y) => { if (y) void practiceTools().reset(); })}>Start again</button></span></div>}
        {store.pendingInvites.map((i) => <div key={i.id} className="preview-banner no-print"><span>You are invited to join <b>{i.orgName}</b> as {i.role}.</span><button type="button" className="btn btn-sm btn-primary" onClick={() => void store.acceptInvitation(i)}>Join</button></div>)}

        <main className="erp-content">
          {store.syncError && <div className="alert-banner" role="alert"><span>{store.syncError}</span><button type="button" className="btn btn-sm" onClick={() => store.setSyncError(null)}>Close</button></div>}
          {!store.online && <div className="alert-banner" role="status"><span><WifiOff size={15} style={{ verticalAlign: -3 }} /> <b>No internet.</b> You can keep selling. Everything else waits until it is back.</span></div>}
          {store.queued.length > 0 && <div className="alert-banner" role="status"><span><b>{store.queued.length}</b> waiting to send from this device.{stuck.length > 0 && <> {stuck.map((q) => <span key={q.id} style={{ display: 'block' }}>{q.show?.customerName || q.show?.shiftNumber || 'Till'}: {q.problem} <button className="btn btn-sm" onClick={() => void askFirst('It has not reached the books. Only delete it if it was entered another way. This cannot be undone.', 'Delete Unsent Entry', { title: 'Delete this entry?', danger: true }).then((y) => { if (y) void store.discardQueued(q.id); })}>Remove</button></span>)}</>}</span><button type="button" className="btn btn-sm" disabled={!store.online} onClick={() => void store.retryQueue()}>Send now</button></div>}
          {activeTab !== 'pos' && activeTab !== 'backups' && store.loaded && <BackupWarning />}
          {store.loaded && !s.exchangeRate && can('rates.edit') && <div className="alert-banner"><span>Set today's ZiG rate before taking ZiG.</span><button className="btn btn-sm" onClick={() => void selectTab('settings')}>Open Settings</button></div>}
          {store.loaded && store.products.length === 0 && can('import') && activeTab !== 'migration' && <div className="preview-banner"><span><b>Your company is ready.</b> Bring your items in from Zoho Books or Excel, or add them one by one.</span><button className="btn btn-sm btn-primary" onClick={() => void selectTab('migration')}>Import data</button></div>}

          {store.loaded && may(activeTab) && REPORT_ON[MODULE[activeTab] || ''] && <div className="page-tools no-print"><DownloadButton key={activeTab} module={REPORT_ON[MODULE[activeTab]!]!} /></div>}
          {!store.loaded ? <Empty title="Getting your company ready…" /> : !may(activeTab) ? <Empty title="This screen is not open to you">Ask the owner if you need it.</Empty> : <React.Suspense key={store.activeOrgId} fallback={<Empty title="Opening…" />}>
            {(activeTab === 'pos' || activeTab === 'sales_receipts') && <PosView key={activeTab} receiptsOnly={activeTab === 'sales_receipts'} initialCart={cart} quote={quote} onClearInitialCart={() => { setCart(undefined); setQuote(undefined); }} />}
            {activeTab === 'inventory' && <InventoryView />}
            {activeTab === 'stock_take' && <StockTakeView />}
            {activeTab === 'customers' && <ContractorsView />}
            {activeTab === 'collections' && <Collections />}
            {activeTab === 'laybys' && <Laybys onNew={() => selectTab('pos')} />}
            {activeTab === 'builders' && <Builders />}
            {activeTab === 'prices' && <PriceList />}
            {activeTab === 'quotes' && <DocumentsView onLoadQuoteToPos={handleLoadQuoteToPos} />}
            {(activeTab === 'invoices' || activeTab === 'recurring_invoices' || activeTab === 'payments_received' || activeTab === 'credit_notes') && <SalesLedgerView mode={activeTab} />}
            {(activeTab === 'vendors' || activeTab === 'purchase_orders') && <ProcurementView mode={activeTab} />}
            {activeTab === 'po_upload' && <PoUpload />}
            {(activeTab === 'bills' || activeTab === 'recurring_bills' || activeTab === 'recurring_expenses' || activeTab === 'payments_made' || activeTab === 'vendor_credits') && <PurchasesLedgerView mode={activeTab} />}
            {(activeTab === 'expenses' || activeTab === 'cashups') && <CashUpsView mode={activeTab} />}
            {activeTab === 'banking' && <BankingView />}
            {activeTab === 'boq' && <BoqView onSendToPos={handleSendBoqToPos} />}
            {activeTab === 'calculator' && <CalculatorView onSell={toTill} />}
            {activeTab === 'rfq_matcher' && <RfqMatcherView />}
            {(activeTab === 'staff' || activeTab === 'payroll') && <PayrollView mode={activeTab} />}
            {(activeTab === 'daily_register' || activeTab === 'advances_loans') && <StaffHubView mode={activeTab} />}
            {activeTab === 'books' && <BooksView />}
            {activeTab === 'position' && <PositionView />}
            {activeTab === 'capital' && <CapitalView />}
            {activeTab === 'old' && <Old />}
            {activeTab === 'insights' && <InsightsView />}
            {activeTab === 'backups' && <Backups />}
            {(activeTab === 'active_modules' || activeTab === 'customisation' || activeTab === 'users_roles' || activeTab === 'audit_backup') && <SystemHubView mode={activeTab} />}
            {activeTab === 'texts' && <Texts onPoint={() => setPoint(true)} />}
            {activeTab === 'migration' && <MigrationView />}
            {activeTab === 'settings' && <SettingsView />}
          </React.Suspense>}
        </main>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
      {store.asking && <Approve ask={store.asking} />}
      {store.needTill && <OpenTill onClose={() => store.setNeedTill(false)} />}
      {store.loaded && seen.length > 0 && <Opened key={seen[seen.length - 1].id} at={seen[seen.length - 1]} back={seen.length > 1 ? () => setSeen(seen.slice(0, -1)) : undefined} onClose={() => setSeen([])} />}
      {mine && <MyLogin onClose={() => setMine(false)} />}
      {point && <PointToEdit onStop={() => setPoint(false)} />}
    </div>
    </ErpContext.Provider>
  );
};
