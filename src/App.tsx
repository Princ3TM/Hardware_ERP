import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Banknote,
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck,
  Camera,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Database,
  ExternalLink,
  Hammer,
  Landmark,
  LogIn,
  LogOut,
  Menu,
  Package,
  Palette,
  PiggyBank,
  Plus,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sliders,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import {
  isEmbeddedIframe,
  normalizeLocalhostUrl,
  signOutUser,
} from './firebase';
import { useErpStore } from './hooks/useErpStore';
import { InsightsView } from './components/InsightsView';
import { BooksView } from './components/BooksView';
import { BoqView } from './components/BoqView';
import { PosView } from './components/PosView';
import { InventoryView } from './components/InventoryView';
import { ProcurementView } from './components/ProcurementView';
import { ContractorsView } from './components/ContractorsView';
import { DocumentsView } from './components/DocumentsView';
import { CashUpsView } from './components/CashUpsView';
import { PayrollView } from './components/PayrollView';
import { SalesLedgerView } from './components/SalesLedgerView';
import { PurchasesLedgerView } from './components/PurchasesLedgerView';
import { BankingView } from './components/BankingView';
import { RfqMatcherView } from './components/RfqMatcherView';
import { StaffHubView } from './components/StaffHubView';
import { SystemHubView } from './components/SystemHubView';
import { MigrationView } from './components/MigrationView';
import { SettingsView } from './components/SettingsView';
import type {
  BillOfQuantities,
  CurrencyCode,
  NavTab,
  SaleItem,
  TradeDocument,
  UserRole,
} from './types';
import {
  calcBoqItemEffectiveQty,
  calcBoqItemTotal,
  formatShopRateSummary,
  getTotalStock,
} from './utils/format';
import { applyBrandColor } from './utils/theme';

const PAGE_TITLES: Record<NavTab, string> = {
  pos: 'Point of Sale',
  inventory: 'Inventory',
  customers: 'Customers',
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
  rfq_matcher: 'Upload BOQ / Quote Photo',
  cashups: 'Till Cash-Ups',
  staff: 'Staff',
  daily_register: 'Daily Register',
  advances_loans: 'Advances & Loans',
  payroll: 'Payroll',
  books: 'Reports & Books',
  insights: 'Overview',
  active_modules: 'Active Modules',
  settings: 'Settings',
  customisation: 'Customisation',
  users_roles: 'Users & Roles',
  audit_backup: 'Audit Log & Backup',
  migration: 'Import Data',
};

const SALES_MENU: { id: NavTab; label: string }[] = [
  { id: 'customers', label: 'Customers' },
  { id: 'quotes', label: 'Quotes' },
  { id: 'invoices', label: 'Invoices' },
  { id: 'sales_receipts', label: 'Sales Receipts' },
  { id: 'recurring_invoices', label: 'Recurring Invoices' },
  { id: 'payments_received', label: 'Payments Received' },
  { id: 'credit_notes', label: 'Credit Notes' },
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

export const App: React.FC = () => {
  const store = useErpStore();
  const [activeTab, setActiveTab] = useState<NavTab>('pos');
  const [salesOpen, setSalesOpen] = useState(true);
  const [purchasesOpen, setPurchasesOpen] = useState(true);
  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>('USD');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingPosCart, setPendingPosCart] = useState<SaleItem[] | undefined>(
    undefined
  );
  const [standaloneUrl, setStandaloneUrl] = useState('');

  useEffect(() => {
    setStandaloneUrl(normalizeLocalhostUrl());
  }, []);

  useEffect(() => {
    applyBrandColor(store.settings.brandColor);
  }, [store.settings.brandColor]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  const isCashier = store.currentRole === 'cashier';

  const lowStockCount = store.products.filter(
    (p) => getTotalStock(p) <= p.reorderLevel
  ).length;

  const selectTab = (id: NavTab) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
  };

  const handleSendBoqToPos = (boq: BillOfQuantities) => {
    const items: SaleItem[] = boq.sections.flatMap((sec) =>
      sec.items.map((it) => {
        const effQty = Math.ceil(calcBoqItemEffectiveQty(it));
        const prod = store.products.find((p) => p.id === it.productId);
        return {
          productId: it.productId || it.id,
          sku: it.sku || 'BOQ-ITEM',
          name: it.description,
          category: prod?.category || 'Hardware & Tools',
          unit: it.unit,
          qty: effQty,
          unitPrice: it.unitRate,
          costPrice: it.costRate ?? prod?.costPrice ?? it.unitRate * 0.72,
          lineTotal: calcBoqItemTotal(it),
        };
      })
    );
    setPendingPosCart(items);
    setActiveTab('pos');
    notify(`Loaded ${items.length} items from ${boq.boqNumber} into Point of Sale.`);
  };

  const handleLoadQuoteToPos = (doc: TradeDocument) => {
    const items: SaleItem[] = doc.items.map((it) => {
      const prod = store.products.find((p) => p.id === it.productId);
      return {
        productId: it.productId || it.name,
        sku: it.sku || 'QT-ITEM',
        name: it.name,
        category: prod?.category || 'Hardware & Tools',
        unit: it.unit,
        qty: it.qty,
        unitPrice: it.unitPrice,
        costPrice: prod?.costPrice ?? it.unitPrice * 0.72,
        lineTotal: it.lineTotal,
      };
    });
    setPendingPosCart(items);
    setActiveTab('pos');
    notify(`Loaded ${doc.docNumber} into Point of Sale.`);
  };

  const showEmptyWorkspacePrompt =
    !store.isPreview &&
    store.products.length === 0 &&
    store.sales.length === 0 &&
    store.boqs.length === 0;

  return (
    <div className="erp-shell">
      {/* Sidebar */}
      <aside className={`erp-sidebar ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="brand-header">
          {store.settings.logoDataUrl ? (
            <img
              src={store.settings.logoDataUrl}
              alt="Shop logo"
              style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover' }}
            />
          ) : (
            <div className="brand-mark">
              <Hammer size={19} />
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">BuildForge</div>
            <div className="brand-sub">Hardware Accounting</div>
          </div>
        </div>

        {/* Company Tenant Switcher */}
        <div style={{ padding: '10px 14px 4px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#7f8e9c', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Building2 size={11} /> Company
          </div>
          {store.organizations.length > 0 ? (
            <select
              aria-label="Active Organization"
              value={store.activeOrgId}
              onChange={(e) => store.setActiveOrgId(e.target.value)}
              style={{
                width: '100%',
                background: '#212c36',
                color: '#ffffff',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 7,
                padding: '6px 9px',
                fontSize: 12.5,
                fontWeight: 600,
                marginBottom: 8,
              }}
            >
              {store.organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          ) : (
            <div style={{ fontSize: 12, color: '#d0dae3', marginBottom: 8 }}>
              No company selected
            </div>
          )}
        </div>

        <nav className="sidebar-nav">
          {/* Top Teller Operations */}
          <button
            type="button"
            className={`nav-item ${activeTab === 'pos' ? 'active-pill' : ''}`}
            onClick={() => selectTab('pos')}
          >
            <ShoppingCart size={16} />
            <span>Point of Sale (Till)</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'inventory' ? 'active-pill' : ''}`}
            onClick={() => selectTab('inventory')}
          >
            <Package size={16} />
            <span>Inventory</span>
            {lowStockCount > 0 && <span className="nav-badge">{lowStockCount}</span>}
          </button>

          {/* Collapsible SALES Menu (Zoho Books) */}
          <button
            type="button"
            className="nav-group-toggle"
            onClick={() => setSalesOpen((v) => !v)}
          >
            {salesOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <ShoppingCart size={15} />
            <span>Sales</span>
          </button>
          {salesOpen && (
            <div className="nav-submenu">
              {SALES_MENU.filter(
                (item) =>
                  !isCashier ||
                  item.id === 'customers' ||
                  item.id === 'quotes' ||
                  item.id === 'invoices' ||
                  item.id === 'sales_receipts'
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-subitem ${activeTab === item.id ? 'active-pill' : ''}`}
                  onClick={() => selectTab(item.id)}
                >
                  <span>{item.label}</span>
                  {activeTab === item.id && <Plus size={14} />}
                </button>
              ))}
            </div>
          )}

          {/* Collapsible PURCHASES Menu (Zoho Books) */}
          {!isCashier && (
            <>
              <button
                type="button"
                className="nav-group-toggle"
                onClick={() => setPurchasesOpen((v) => !v)}
              >
                {purchasesOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <ShoppingBag size={15} />
                <span>Purchases</span>
              </button>
              {purchasesOpen && (
                <div className="nav-submenu">
                  {PURCHASES_MENU.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`nav-subitem ${activeTab === item.id ? 'active-pill' : ''}`}
                      onClick={() => selectTab(item.id)}
                    >
                      <span>{item.label}</span>
                      {activeTab === item.id && <Plus size={14} />}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Estimating & BOQ */}
          <div className="nav-section-label">Estimating & BOQ</div>
          <button
            type="button"
            className={`nav-item ${activeTab === 'boq' ? 'active-pill' : ''}`}
            onClick={() => selectTab('boq')}
          >
            <ClipboardList size={16} />
            <span>Bill of Quantities</span>
            {store.boqs.length > 0 && <span className="nav-badge">{store.boqs.length}</span>}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'rfq_matcher' ? 'active-pill' : ''}`}
            onClick={() => selectTab('rfq_matcher')}
          >
            <Camera size={16} />
            <span>Upload BOQ / Quote Photo</span>
          </button>

          {/* Banking & Cash */}
          <div className="nav-section-label">Banking & Cash</div>
          {!isCashier && (
            <button
              type="button"
              className={`nav-item ${activeTab === 'banking' ? 'active-pill' : ''}`}
              onClick={() => selectTab('banking')}
            >
              <Landmark size={16} />
              <span>Banking</span>
            </button>
          )}
          <button
            type="button"
            className={`nav-item ${activeTab === 'cashups' ? 'active-pill' : ''}`}
            onClick={() => selectTab('cashups')}
          >
            <Wallet size={16} />
            <span>Till Cash-Ups</span>
          </button>

          {/* Staff & Payroll */}
          {!isCashier && (store.settings.activeModules?.staff_payroll ?? true) && (
            <>
              <div className="nav-section-label">Staff & Payroll</div>
              <button
                type="button"
                className={`nav-item ${activeTab === 'staff' ? 'active-pill' : ''}`}
                onClick={() => selectTab('staff')}
              >
                <UserPlus size={16} />
                <span>Staff</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === 'daily_register' ? 'active-pill' : ''}`}
                onClick={() => selectTab('daily_register')}
                title="Daily register — Who came in today"
              >
                <CalendarCheck size={16} />
                <span>Daily register</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === 'advances_loans' ? 'active-pill' : ''}`}
                onClick={() => selectTab('advances_loans')}
              >
                <PiggyBank size={16} />
                <span>Advances & loans</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === 'payroll' ? 'active-pill' : ''}`}
                onClick={() => selectTab('payroll')}
              >
                <Banknote size={16} />
                <span>Payroll</span>
              </button>
            </>
          )}

          {/* Accounting & Reports */}
          {!isCashier && (store.settings.activeModules?.accounting ?? true) && (
            <>
              <div className="nav-section-label">Accounting & Reports</div>
              <button
                type="button"
                className={`nav-item ${activeTab === 'books' ? 'active-pill' : ''}`}
                onClick={() => selectTab('books')}
              >
                <BookOpen size={16} />
                <span>Reports & Books</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === 'insights' ? 'active-pill' : ''}`}
                onClick={() => selectTab('insights')}
              >
                <BarChart3 size={16} />
                <span>Overview</span>
              </button>
            </>
          )}

          {/* System */}
          <div className="nav-section-label">System</div>
          {!isCashier && (
            <button
              type="button"
              className={`nav-item ${activeTab === 'active_modules' ? 'active-pill' : ''}`}
              onClick={() => selectTab('active_modules')}
            >
              <Sliders size={16} />
              <span>Active Modules</span>
            </button>
          )}
          <button
            type="button"
            className={`nav-item ${activeTab === 'settings' ? 'active-pill' : ''}`}
            onClick={() => selectTab('settings')}
          >
            <Settings size={16} />
            <span>Settings</span>
          </button>
          {!isCashier && (
            <>
              <button
                type="button"
                className={`nav-item ${activeTab === 'customisation' ? 'active-pill' : ''}`}
                onClick={() => selectTab('customisation')}
              >
                <Palette size={16} />
                <span>Customisation</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === 'users_roles' ? 'active-pill' : ''}`}
                onClick={() => selectTab('users_roles')}
              >
                <Users size={16} />
                <span>Users & roles</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === 'audit_backup' ? 'active-pill' : ''}`}
                onClick={() => selectTab('audit_backup')}
              >
                <ShieldCheck size={16} />
                <span>Audit log & backup</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === 'migration' ? 'active-pill' : ''}`}
                onClick={() => selectTab('migration')}
              >
                <ArrowRightLeft size={16} />
                <span>Import Data</span>
              </button>
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontWeight: 600, color: '#e5ebf0', fontSize: 12, textTransform: 'capitalize' }}>
              {store.currentRole}
            </span>
            {store.isPreview && (
              <select
                aria-label="Preview role"
                value={store.previewRole}
                onChange={(e) => {
                  const next = e.target.value as UserRole;
                  store.setPreviewRole(next);
                  if (next === 'cashier') setActiveTab('pos');
                }}
                style={{
                  background: '#212c36',
                  color: '#f5f7f9',
                  border: '1px solid rgba(255,255,255,0.16)',
                  borderRadius: 5,
                  fontSize: 11,
                  padding: '2px 5px',
                }}
              >
                <option value="owner">Owner View</option>
                <option value="cashier">Teller View</option>
              </select>
            )}
          </div>
          <div className="mono" style={{ fontSize: 11 }}>
            {formatShopRateSummary(store.settings)}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="erp-main">
        <header className="erp-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            <div className="page-title-block">
              <h1>{PAGE_TITLES[activeTab]}</h1>
            </div>
          </div>

          <div className="topbar-right">
            <div className="no-print" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {activeTab !== 'pos' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => selectTab('pos')}
                >
                  <Plus size={13} /> Sale
                </button>
              )}
              {!isCashier && activeTab !== 'bills' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => selectTab('bills')}
                >
                  <Plus size={13} /> Bill
                </button>
              )}
              {!isCashier && activeTab !== 'books' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => selectTab('books')}
                >
                  Reports
                </button>
              )}
            </div>

            <div className="currency-switch" title="Display Currency">
              <button
                type="button"
                className={`currency-btn ${displayCurrency === 'USD' ? 'active' : ''}`}
                onClick={() => setDisplayCurrency('USD')}
              >
                USD
              </button>
              <button
                type="button"
                className={`currency-btn ${displayCurrency === 'ZWG' ? 'active' : ''}`}
                onClick={() => setDisplayCurrency('ZWG')}
              >
                ZWG
              </button>
            </div>

            {store.user ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {store.user.displayName || store.user.email}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => signOutUser()}
                >
                  <LogOut size={13} /> Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-dark btn-sm"
                onClick={() => store.ensureAuthenticated()}
              >
                <LogIn size={14} /> Sign in
              </button>
            )}
          </div>
        </header>

        {store.pendingInvites.length > 0 && (
          <div className="preview-banner no-print" style={{ background: '#ebf4fa', borderColor: '#bdd9ed', color: '#133d5c' }}>
            <span>
              <UserCheck size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Invitation to join{' '}
              <strong>{store.pendingInvites.map((inv) => inv.orgName).join(', ')}</strong>
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              {store.pendingInvites.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={async () => {
                    const ok = await store.acceptInvitation(inv);
                    if (ok) notify(`Joined ${inv.orgName} as ${inv.role}.`);
                  }}
                >
                  Accept ({inv.role})
                </button>
              ))}
            </div>
          </div>
        )}

        {store.isPreview && (
          <div className="preview-banner no-print">
            <span>
              <strong>Demo Company</strong> — Sign in with Google to save your own company books, inventory, and payroll.
            </span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => store.ensureAuthenticated()}
              >
                <LogIn size={13} /> Sign in with Google
              </button>
              {(store.needsExternalBrowser || isEmbeddedIframe()) &&
                standaloneUrl && (
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-sm"
                  >
                    <ExternalLink size={13} /> Open in Browser
                  </a>
                )}
            </div>
          </div>
        )}

        {showEmptyWorkspacePrompt && (
          <div className="preview-banner no-print" style={{ background: '#e9f6f0', borderColor: '#b7e3ce', color: '#134e35' }}>
            <span>
              <strong>Company Ready</strong> — Import from Zoho/QuickBooks/Excel or load sample items.
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm btn-dark"
                onClick={() => selectTab('migration')}
              >
                <ArrowRightLeft size={13} /> Import Data
              </button>
              <button
                type="button"
                className="btn btn-sm btn-success"
                disabled={store.seeding}
                onClick={async () => {
                  const ok = await store.seedSampleData();
                  if (ok) notify('Loaded sample company data.');
                }}
              >
                <Database size={13} />
                {store.seeding ? 'Loading...' : 'Load Sample Data'}
              </button>
            </div>
          </div>
        )}

        <main className="erp-content">
          {store.syncError && (
            <div className="alert-banner" role="alert">
              <span>{store.syncError}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                {store.needsExternalBrowser && standaloneUrl && (
                  <a href={standaloneUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
                    <ExternalLink size={13} /> Open in Browser
                  </a>
                )}
                <button type="button" className="btn btn-sm" onClick={() => store.setSyncError(null)}>
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {!store.isOnline && (
            <div className="alert-banner" role="alert" style={{ background: 'var(--warning-soft)', color: 'var(--warning)', borderColor: '#f0d8a8' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <WifiOff size={15} />
                <strong>Offline:</strong> Changes will sync once internet reconnects.
              </span>
            </div>
          )}

          {(activeTab === 'pos' || activeTab === 'sales_receipts') && (
            <PosView
              settings={store.settings}
              displayCurrency={displayCurrency}
              currentRole={store.currentRole}
              products={store.products}
              sales={store.sales}
              contractors={store.contractors}
              initialCart={pendingPosCart}
              onClearInitialCart={() => setPendingPosCart(undefined)}
              onRecordSale={store.recordSale}
              onVoidOrReturnSale={store.voidOrReturnSale}
              onCreateDeliveryNote={store.saveTradeDocument}
              onNotify={notify}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryView
              settings={store.settings}
              displayCurrency={displayCurrency}
              products={store.products}
              stockTransfers={store.stockTransfers}
              isCashier={isCashier}
              onSaveProduct={store.saveProduct}
              onDeleteProduct={store.deleteProduct}
              onTransferStock={store.transferStock}
              onUnpackBulkStock={store.unpackBulkStock}
              onNotify={notify}
            />
          )}

          {activeTab === 'customers' && (
            <ContractorsView
              settings={store.settings}
              displayCurrency={displayCurrency}
              contractors={store.contractors}
              sales={store.sales}
              creditNotes={store.creditNotes}
              payments={store.payments}
              onSaveContractor={store.saveContractor}
              onNotify={notify}
            />
          )}

          {activeTab === 'quotes' && (
            <DocumentsView
              settings={store.settings}
              displayCurrency={displayCurrency}
              documents={store.documents}
              products={store.products}
              onSaveDocument={store.saveTradeDocument}
              onUpdateStatus={store.updateTradeDocumentStatus}
              onLoadQuoteToPos={handleLoadQuoteToPos}
              onConvertQuoteToInvoice={store.convertQuoteToInvoice}
              onNavigate={selectTab}
              onNotify={notify}
            />
          )}

          {(activeTab === 'invoices' ||
            activeTab === 'recurring_invoices' ||
            activeTab === 'payments_received' ||
            activeTab === 'credit_notes') && (
            <SalesLedgerView
              mode={activeTab}
              settings={store.settings}
              displayCurrency={displayCurrency}
              sales={store.sales}
              products={store.products}
              bankAccounts={store.bankAccounts}
              contractors={store.contractors}
              payments={store.payments}
              creditNotes={store.creditNotes}
              recurringTemplates={store.recurringTemplates}
              onRecordSale={store.recordSale}
              onRecordInvoicePayment={store.recordInvoicePayment}
              onRecordPayment={store.recordPayment}
              onSaveCreditNote={store.saveCreditNote}
              onApplyCreditNote={store.applyCreditNote}
              onSaveRecurring={store.saveRecurringTemplate}
              onRunRecurring={store.runRecurringTemplate}
              onNewInvoice={() => selectTab('pos')}
              onNotify={notify}
            />
          )}

          {(activeTab === 'vendors' || activeTab === 'purchase_orders') && (
            <ProcurementView
              settings={store.settings}
              displayCurrency={displayCurrency}
              suppliers={store.suppliers}
              purchaseOrders={store.purchaseOrders}
              products={store.products}
              bills={store.bills}
              payments={store.payments}
              onSaveSupplier={store.saveSupplier}
              onSavePo={store.savePurchaseOrder}
              onReceivePo={store.receivePurchaseOrder}
              onConvertPoToBill={store.convertPoToBill}
              onNavigate={selectTab}
              onNotify={notify}
            />
          )}

          {(activeTab === 'bills' ||
            activeTab === 'recurring_bills' ||
            activeTab === 'recurring_expenses' ||
            activeTab === 'payments_made' ||
            activeTab === 'vendor_credits') && (
            <PurchasesLedgerView
              mode={activeTab}
              settings={store.settings}
              displayCurrency={displayCurrency}
              suppliers={store.suppliers}
              bills={store.bills}
              payments={store.payments}
              creditNotes={store.creditNotes}
              recurringTemplates={store.recurringTemplates}
              onSaveBill={store.saveBill}
              onRecordPayment={store.recordPayment}
              onSaveCreditNote={store.saveCreditNote}
              onApplyCreditNote={store.applyCreditNote}
              onSaveRecurring={store.saveRecurringTemplate}
              onRunRecurring={store.runRecurringTemplate}
              onNotify={notify}
            />
          )}

          {(activeTab === 'expenses' || activeTab === 'cashups') && (
            <CashUpsView
              settings={store.settings}
              displayCurrency={displayCurrency}
              shifts={store.shifts}
              expenses={store.expenses}
              sales={store.sales}
              currentUserName={
                store.user?.displayName || store.user?.email || 'Teller'
              }
              onSaveShift={store.saveShift}
              onSaveExpense={store.saveExpense}
              onNotify={notify}
            />
          )}

          {activeTab === 'banking' && (
            <BankingView
              bankAccounts={store.bankAccounts}
              bankTransactions={store.bankTransactions}
              settings={store.settings}
              displayCurrency={displayCurrency}
              onSaveAccount={store.saveBankAccount}
              onRecordTransaction={store.recordBankTransaction}
              onToggleReconciled={store.toggleBankReconciled}
              onNotify={notify}
            />
          )}

          {activeTab === 'boq' && (
            <BoqView
              settings={store.settings}
              displayCurrency={displayCurrency}
              boqs={store.boqs}
              products={store.products}
              contractors={store.contractors}
              onSaveBoq={store.saveBoq}
              onDeleteBoq={store.deleteBoq}
              onConvertToQuote={store.saveTradeDocument}
              onSendToPos={handleSendBoqToPos}
              onNotify={notify}
            />
          )}

          {activeTab === 'rfq_matcher' && (
            <RfqMatcherView
              products={store.products}
              settings={store.settings}
              displayCurrency={displayCurrency}
              onApproveAndCreate={store.approveRfqAndCreateStock}
              onNavigate={selectTab}
              onNotify={notify}
            />
          )}

          {(activeTab === 'staff' || activeTab === 'payroll') && (
            <PayrollView
              initialTab={activeTab === 'staff' ? 'employees' : 'runs'}
              settings={store.settings}
              displayCurrency={displayCurrency}
              employees={store.employees}
              payRuns={store.payRuns}
              onSaveEmployee={store.saveEmployee}
              onDeleteEmployee={store.deleteEmployee}
              onRunPayroll={store.runPayroll}
              onNotify={notify}
            />
          )}

          {(activeTab === 'daily_register' || activeTab === 'advances_loans') && (
            <StaffHubView
              mode={activeTab}
              settings={store.settings}
              displayCurrency={displayCurrency}
              employees={store.employees}
              attendance={store.attendance}
              staffAdvances={store.staffAdvances}
              onSaveAttendance={store.saveAttendance}
              onSaveAdvance={store.saveStaffAdvance}
              onRepayAdvance={store.repayStaffAdvance}
              onNotify={notify}
            />
          )}

          {activeTab === 'books' && (
            <BooksView
              settings={store.settings}
              displayCurrency={displayCurrency}
              products={store.products}
              sales={store.sales}
              expenses={store.expenses}
              contractors={store.contractors}
              purchaseOrders={store.purchaseOrders}
              bills={store.bills}
              creditNotes={store.creditNotes}
              payments={store.payments}
              chartAccounts={store.chartAccounts}
              shifts={store.shifts}
              journals={store.journals}
              stockAdjustments={store.stockAdjustments}
              activityLogs={store.activityLogs}
              onSaveJournal={store.saveJournal}
              onRecordAdjustment={store.recordStockAdjustment}
              onSaveChartAccount={store.saveChartAccount}
              onNotify={notify}
            />
          )}

          {activeTab === 'insights' && (
            <InsightsView
              settings={store.settings}
              displayCurrency={displayCurrency}
              products={store.products}
              sales={store.sales}
              boqs={store.boqs}
              contractors={store.contractors}
              purchaseOrders={store.purchaseOrders}
              onNavigate={selectTab}
            />
          )}

          {(activeTab === 'active_modules' ||
            activeTab === 'customisation' ||
            activeTab === 'users_roles' ||
            activeTab === 'audit_backup') && (
            <SystemHubView
              mode={activeTab}
              settings={store.settings}
              activeOrg={store.activeOrg}
              currentRole={store.currentRole}
              activityLogs={store.activityLogs}
              backupPayload={{
                settings: store.settings,
                products: store.products,
                sales: store.sales,
                boqs: store.boqs,
                contractors: store.contractors,
                suppliers: store.suppliers,
                purchaseOrders: store.purchaseOrders,
                bills: store.bills,
                creditNotes: store.creditNotes,
                payments: store.payments,
                expenses: store.expenses,
                employees: store.employees,
                payRuns: store.payRuns,
                attendance: store.attendance,
                staffAdvances: store.staffAdvances,
                bankAccounts: store.bankAccounts,
                bankTransactions: store.bankTransactions,
                journals: store.journals,
              }}
              onSaveSettings={store.saveSettings}
              onCreateOrganization={store.createOrganization}
              onInviteMember={store.inviteMember}
              onUpdateMemberRole={store.updateMemberRole}
              onNavigate={selectTab}
              onNotify={notify}
            />
          )}

          {activeTab === 'migration' && (
            <MigrationView
              settings={store.settings}
              products={store.products}
              contractors={store.contractors}
              suppliers={store.suppliers}
              onBulkImport={store.bulkImportRecords}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={store.settings}
              activeOrg={store.activeOrg}
              currentRole={store.currentRole}
              seeding={store.seeding}
              onSaveSettings={store.saveSettings}
              onCreateOrganization={store.createOrganization}
              onInviteMember={store.inviteMember}
              onUpdateMemberRole={store.updateMemberRole}
              onSeedSampleData={store.seedSampleData}
              onNavigate={selectTab}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
