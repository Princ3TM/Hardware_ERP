import React, { useEffect, useState } from 'react';
import {
  Database,
  Edit3,
  Lock,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  CurrencyCode,
  NavTab,
  Organization,
  ShopSettings,
  UserRole,
} from '../types';
import { DEFAULT_UNITS } from '../types';
import { applyBrandColor } from '../utils/theme';

interface SettingsViewProps {
  settings: ShopSettings;
  activeOrg: Organization;
  currentRole: UserRole;
  seeding: boolean;
  onSaveSettings: (
    next: Omit<ShopSettings, 'ownerId' | 'id'>
  ) => Promise<boolean>;
  onCreateOrganization: (name: string, address: string) => Promise<boolean>;
  onInviteMember: (
    name: string,
    email: string,
    role: UserRole
  ) => Promise<boolean>;
  onUpdateMemberRole: (
    email: string,
    role: UserRole,
    active: boolean
  ) => Promise<boolean>;
  onSeedSampleData: () => Promise<boolean>;
  onNavigate?: (tab: NavTab) => void;
  onNotify: (msg: string) => void;
}

type SettingsTab =
  | 'business'
  | 'hours'
  | 'till'
  | 'forecast'
  | 'daily_report'
  | 'receipts'
  | 'packaging'
  | 'alerts'
  | 'payroll_tax'
  | 'security'
  | 'suppliers_lists'
  | 'units'
  | 'month_lock';

interface CustomDailyReportBlock {
  id: string;
  title: string;
  metric:
    | 'cement_bags'
    | 'top_skus'
    | 'usd_zig_split'
    | 'deliveries'
    | 'credit_sales'
    | 'custom_note';
  note?: string;
  enabled: boolean;
}

export interface CustomPayrollDeduction {
  id: string;
  name: string;
  calcType: 'pct_gross' | 'pct_paye' | 'fixed_usd';
  value: number;
  employerOnly: boolean;
  active: boolean;
}

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: 'business', label: 'Business & website' },
  { id: 'hours', label: 'Opening hours' },
  { id: 'till', label: 'Till & money' },
  { id: 'forecast', label: 'Forecast & warnings' },
  { id: 'daily_report', label: 'Daily report template' },
  { id: 'receipts', label: 'Receipts & printer' },
  { id: 'packaging', label: 'Delivery & packaging' },
  { id: 'alerts', label: 'Alert levels' },
  { id: 'payroll_tax', label: 'Payroll & tax' },
  { id: 'security', label: 'Sign-in & security' },
  { id: 'suppliers_lists', label: 'Suppliers & lists' },
  { id: 'units', label: 'Units of measure' },
  { id: 'month_lock', label: 'Month-end lock' },
];

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  activeOrg,
  currentRole,
  seeding,
  onSaveSettings,
  onSeedSampleData,
  onNavigate,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('business');
  const [saving, setSaving] = useState(false);

  const cfg = (settings.erpConfig || {}) as Record<string, unknown>;

  // Core org settings
  const [shopName, setShopName] = useState(settings.shopName);
  const [website, setWebsite] = useState(settings.website || '');
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [taxNumber, setTaxNumber] = useState(settings.taxNumber);
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(settings.baseCurrency);
  const [exchangeRate, setExchangeRate] = useState(settings.exchangeRate);
  const [vatRegistered, setVatRegistered] = useState(settings.vatRegistered ?? true);
  const [vatRate, setVatRate] = useState(settings.vatRate);
  const [branches, setBranches] = useState<string[]>(settings.branches);
  const [newBranch, setNewBranch] = useState('');
  const [returnsPolicy, setReturnsPolicy] = useState(settings.returnsPolicy || '');
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter || '');
  const [lockDate, setLockDate] = useState(settings.lockDate || '');
  const [cashierMaxDiscount, setCashierMaxDiscount] = useState(settings.cashierMaxDiscount ?? 5);
  const [managerMaxDiscount, setManagerMaxDiscount] = useState(settings.managerMaxDiscount ?? 20);
  const [allowNegativeStock, setAllowNegativeStock] = useState(settings.allowNegativeStock ?? true);
  const [receiptPaperMm, setReceiptPaperMm] = useState(settings.receiptPaperMm ?? 80);
  const [fiscalDeviceId, setFiscalDeviceId] = useState(settings.fiscalDeviceId || '');
  const [fiscalEnabled, setFiscalEnabled] = useState(settings.fiscalEnabled ?? false);

  // Extended Sogo-style settings stored in erpConfig
  const [openingHours, setOpeningHours] = useState<Record<string, { open: string; close: string; closed: boolean }>>(
    () =>
      (cfg.openingHours as Record<string, { open: string; close: string; closed: boolean }>) || {
        Monday: { open: '07:30', close: '17:00', closed: false },
        Tuesday: { open: '07:30', close: '17:00', closed: false },
        Wednesday: { open: '07:30', close: '17:00', closed: false },
        Thursday: { open: '07:30', close: '17:00', closed: false },
        Friday: { open: '07:30', close: '17:00', closed: false },
        Saturday: { open: '08:00', close: '13:30', closed: false },
        Sunday: { open: '09:00', close: '12:00', closed: true },
      }
  );
  const [forecastDays, setForecastDays] = useState(Number(cfg.forecastDays ?? 14));
  const [overdueWarnDays, setOverdueWarnDays] = useState(Number(cfg.overdueWarnDays ?? 30));
  const [reportSections, setReportSections] = useState<Record<string, boolean>>(
    () =>
      (cfg.reportSections as Record<string, boolean>) || {
        salesByMethod: true,
        tillVariance: true,
        expensesSummary: true,
        lowStockItems: true,
        contractorBalances: false,
      }
  );
  const [customDailyReports, setCustomDailyReports] = useState<CustomDailyReportBlock[]>(
    () =>
      (cfg.customDailyReports as CustomDailyReportBlock[]) || [
        { id: 'cdr-cement', title: 'Cement Bags Sold Today', metric: 'cement_bags', enabled: true },
        { id: 'cdr-top5', title: 'Top 5 Selling SKUs', metric: 'top_skus', enabled: true },
      ]
  );
  const [newReportTitle, setNewReportTitle] = useState('');
  const [newReportMetric, setNewReportMetric] = useState<CustomDailyReportBlock['metric']>('usd_zig_split');
  const [newReportNote, setNewReportNote] = useState('');

  const [deliveryBaseFee, setDeliveryBaseFee] = useState(Number(cfg.deliveryBaseFee ?? 25));
  const [palletDeposit, setPalletDeposit] = useState(Number(cfg.palletDeposit ?? 10));
  const [packagingNote, setPackagingNote] = useState(
    String(cfg.packagingNote ?? 'Cement bags loaded dry; tarpaulin required for rain.')
  );
  const [defaultReorderLevel, setDefaultReorderLevel] = useState(Number(cfg.defaultReorderLevel ?? 20));
  const [creditAlertPct, setCreditAlertPct] = useState(Number(cfg.creditAlertPct ?? 80));
  const [nssaRate, setNssaRate] = useState(Number(cfg.nssaRate ?? 4.5));
  const [aidsLevyRate, setAidsLevyRate] = useState(Number(cfg.aidsLevyRate ?? 3));
  const [zimdefRate, setZimdefRate] = useState(Number(cfg.zimdefRate ?? 1));
  const [defaultPayDay, setDefaultPayDay] = useState(Number(cfg.defaultPayDay ?? 25));
  const [customDeductions, setCustomDeductions] = useState<CustomPayrollDeduction[]>(
    () =>
      (cfg.customDeductions as CustomPayrollDeduction[]) || [
        { id: 'ded-nssa', name: 'NSSA (Employee)', calcType: 'pct_gross', value: 4.5, employerOnly: false, active: true },
        { id: 'ded-aids', name: 'AIDS Levy', calcType: 'pct_paye', value: 3, employerOnly: false, active: true },
        { id: 'ded-zimdef', name: 'ZIMDEF', calcType: 'pct_gross', value: 1, employerOnly: true, active: true },
      ]
  );
  const [newDedName, setNewDedName] = useState('');
  const [newDedType, setNewDedType] = useState<CustomPayrollDeduction['calcType']>('pct_gross');
  const [newDedVal, setNewDedVal] = useState(2);
  const [newDedEmployer, setNewDedEmployer] = useState(false);

  const [defaultSupplierTerms, setDefaultSupplierTerms] = useState(Number(cfg.defaultSupplierTerms ?? 30));
  const [defaultLeadDays, setDefaultLeadDays] = useState(Number(cfg.defaultLeadDays ?? 3));

  // Units of measure add/edit/toggle
  const [activeUnits, setActiveUnits] = useState<string[]>(
    () => (cfg.activeUnits as string[]) || [...DEFAULT_UNITS]
  );
  const [allUnits, setAllUnits] = useState<string[]>(() => {
    const saved = (cfg.allUnits as string[]) || (cfg.activeUnits as string[]) || [];
    return Array.from(new Set([...DEFAULT_UNITS, ...saved]));
  });
  const [newUnitName, setNewUnitName] = useState('');
  const [editingUnitIdx, setEditingUnitIdx] = useState<number | null>(null);
  const [editingUnitVal, setEditingUnitVal] = useState('');

  useEffect(() => {
    setShopName(settings.shopName);
    setWebsite(settings.website || '');
    setAddress(settings.address);
    setPhone(settings.phone);
    setTaxNumber(settings.taxNumber);
    setBaseCurrency(settings.baseCurrency);
    setExchangeRate(settings.exchangeRate);
    setVatRegistered(settings.vatRegistered ?? true);
    setVatRate(settings.vatRate);
    setBranches(settings.branches);
    setReturnsPolicy(settings.returnsPolicy || '');
    setReceiptFooter(settings.receiptFooter || '');
    setLockDate(settings.lockDate || '');
    setCashierMaxDiscount(settings.cashierMaxDiscount ?? 5);
    setManagerMaxDiscount(settings.managerMaxDiscount ?? 20);
    setAllowNegativeStock(settings.allowNegativeStock ?? true);
    setReceiptPaperMm(settings.receiptPaperMm ?? 80);
    setFiscalDeviceId(settings.fiscalDeviceId || '');
    setFiscalEnabled(settings.fiscalEnabled ?? false);
  }, [settings]);

  const canEditOrg = currentRole === 'owner' || currentRole === 'manager';

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    const parsedVat = Number(vatRate);
    const safeVatRate = Number.isFinite(parsedVat)
      ? Math.max(0, Math.min(50, parsedVat))
      : 15;
    const prevRate = Number(settings.exchangeRate || 26.5);
    const nextRate = Number(exchangeRate) || 26.5;
    const existingHistory = Array.isArray(cfg.fxRateHistory)
      ? (cfg.fxRateHistory as { date: string; rate: number; updatedBy: string }[])
      : [];
    const nextFxHistory =
      Math.abs(nextRate - prevRate) > 0.001 || existingHistory.length === 0
        ? [
            {
              date: new Date().toISOString().slice(0, 16).replace('T', ' '),
              rate: nextRate,
              updatedBy: currentRole,
            },
            ...existingHistory,
          ].slice(0, 60)
        : existingHistory;

    try {
      const ok = await onSaveSettings({
        shopName: shopName.trim(),
        website: website.trim() || undefined,
        address: address.trim(),
        phone: phone.trim(),
        taxNumber: taxNumber.trim(),
        baseCurrency,
        secondaryCurrency: baseCurrency === 'USD' ? 'ZWG' : 'USD',
        exchangeRate: nextRate,
        vatRate: safeVatRate,
        vatRegistered,
        branches: branches.length > 0 ? branches : ['Main Yard'],
        returnsPolicy: returnsPolicy.trim() || undefined,
        receiptFooter: receiptFooter.trim() || undefined,
        brandColor: settings.brandColor,
        logoDataUrl: settings.logoDataUrl,
        lockDate: lockDate || undefined,
        cashierMaxDiscount: Number.isFinite(Number(cashierMaxDiscount)) ? Number(cashierMaxDiscount) : 5,
        managerMaxDiscount: Number.isFinite(Number(managerMaxDiscount)) ? Number(managerMaxDiscount) : 20,
        allowNegativeStock,
        receiptPaperMm: receiptPaperMm === 58 ? 58 : 80,
        fiscalDeviceId: fiscalDeviceId.trim() || undefined,
        fiscalEnabled,
        activeModules: settings.activeModules,
        erpConfig: {
          ...cfg,
          openingHours,
          forecastDays,
          overdueWarnDays,
          reportSections,
          customDailyReports,
          deliveryBaseFee,
          palletDeposit,
          packagingNote,
          defaultReorderLevel,
          creditAlertPct,
          nssaRate,
          aidsLevyRate,
          zimdefRate,
          defaultPayDay,
          customDeductions,
          defaultSupplierTerms,
          defaultLeadDays,
          activeUnits: activeUnits.length > 0 ? activeUnits : [...DEFAULT_UNITS],
          allUnits,
          fxRateHistory: nextFxHistory,
        },
      });
      if (ok) {
        if (settings.brandColor) applyBrandColor(settings.brandColor);
        onNotify('Settings saved.');
      }
    } finally {
      setSaving(false);
    }
  };

  const addUnit = () => {
    const clean = newUnitName.trim();
    if (!clean) return;
    if (allUnits.some((u) => u.toLowerCase() === clean.toLowerCase())) {
      onNotify(`Unit "${clean}" already exists.`);
      return;
    }
    setAllUnits((prev) => [...prev, clean]);
    setActiveUnits((prev) => [...prev, clean]);
    setNewUnitName('');
  };

  const commitEditUnit = (idx: number) => {
    const oldName = allUnits[idx];
    const clean = editingUnitVal.trim();
    if (!clean || !oldName) {
      setEditingUnitIdx(null);
      return;
    }
    setAllUnits((prev) => prev.map((u, i) => (i === idx ? clean : u)));
    setActiveUnits((prev) => prev.map((u) => (u === oldName ? clean : u)));
    setEditingUnitIdx(null);
    setEditingUnitVal('');
  };

  const removeUnit = (unit: string) => {
    if (allUnits.length <= 1) return;
    setAllUnits((prev) => prev.filter((u) => u !== unit));
    setActiveUnits((prev) => prev.filter((u) => u !== unit));
  };

  const addCustomReport = () => {
    const title = newReportTitle.trim();
    if (!title) return;
    setCustomDailyReports((prev) => [
      ...prev,
      {
        id: `cdr-${Date.now()}`,
        title,
        metric: newReportMetric,
        note: newReportNote.trim() || undefined,
        enabled: true,
      },
    ]);
    setNewReportTitle('');
    setNewReportNote('');
  };

  const addCustomDeduction = (preset?: Omit<CustomPayrollDeduction, 'id' | 'active'>) => {
    const name = (preset?.name ?? newDedName).trim();
    if (!name) return;
    setCustomDeductions((prev) => [
      ...prev,
      {
        id: `ded-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        name,
        calcType: preset?.calcType ?? newDedType,
        value: Number(preset?.value ?? newDedVal) || 0,
        employerOnly: preset?.employerOnly ?? newDedEmployer,
        active: true,
      },
    ]);
    if (!preset) {
      setNewDedName('');
      setNewDedVal(2);
      setNewDedEmployer(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Sogo-style Horizontal Tab Navigation */}
      <div
        className="panel"
        style={{
          padding: '8px 14px 0',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 4,
          borderBottom: '1px solid var(--border)',
        }}
      >
        {SETTINGS_TABS.map((t) => {
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              style={{
                background: 'transparent',
                border: 'none',
                borderBottom: isActive
                  ? '2.5px solid var(--accent)'
                  : '2.5px solid transparent',
                color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                fontWeight: isActive ? 700 : 500,
                fontSize: 13,
                padding: '9px 13px',
                cursor: 'pointer',
                transition: 'color 0.15s, border-color 0.15s',
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content Panel */}
      <form className="panel" onSubmit={handleSave}>
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {activeTab === 'business' && (
            <>
              <h3 style={{ margin: 0 }}>Business & Website</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Hardware Shop / Company Name</label>
                  <input className="input" value={shopName} onChange={(e) => setShopName(e.target.value)} disabled={!canEditOrg} required />
                </div>
                <div className="field">
                  <label>Website / Online Catalogue URL</label>
                  <input className="input" placeholder="https://yourshop.co.zw" value={website} onChange={(e) => setWebsite(e.target.value)} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Phone / WhatsApp Business</label>
                  <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>VAT Registration Status</label>
                  <select
                    className="select"
                    value={vatRegistered ? 'yes' : 'no'}
                    onChange={(e) => setVatRegistered(e.target.value === 'yes')}
                    disabled={!canEditOrg}
                  >
                    <option value="yes">VAT Registered (Show VAT & Tax Invoice)</option>
                    <option value="no">Not VAT Registered (Hide VAT on Receipts/Invoices)</option>
                  </select>
                </div>
                {vatRegistered && (
                  <div className="field">
                    <label>ZIMRA TIN / VAT Registration #</label>
                    <input className="input mono" value={taxNumber} onChange={(e) => setTaxNumber(e.target.value)} disabled={!canEditOrg} />
                  </div>
                )}
                <div className="field" style={{ gridColumn: vatRegistered ? 'span 1' : 'span 2' }}>
                  <label>Physical Yard / Shop Address</label>
                  <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} disabled={!canEditOrg} />
                </div>
              </div>
              <div>
                <label className="field-label">Active Shop Branches & Depots</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                  {branches.map((b) => (
                    <span key={b} className="badge badge-neutral" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px' }}>
                      {b}
                      {canEditOrg && branches.length > 1 && (
                        <button type="button" onClick={() => setBranches((prev) => prev.filter((x) => x !== b))} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, color: 'inherit' }}>
                          <Trash2 size={12} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {canEditOrg && (
                  <div style={{ display: 'flex', gap: 8, maxWidth: 360 }}>
                    <input className="input" placeholder="Add branch name..." value={newBranch} onChange={(e) => setNewBranch(e.target.value)} />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        const t = newBranch.trim();
                        if (t && !branches.includes(t)) {
                          setBranches((prev) => [...prev, t]);
                          setNewBranch('');
                        }
                      }}
                    >
                      <Plus size={14} /> Add
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'hours' && (
            <>
              <h3 style={{ margin: 0 }}>Opening Hours</h3>
              <div className="table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Day</th>
                      <th>Status</th>
                      <th>Opens</th>
                      <th>Closes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {DAYS.map((day) => {
                      const row = openingHours[day] || { open: '08:00', close: '17:00', closed: false };
                      return (
                        <tr key={day}>
                          <td style={{ fontWeight: 600 }}>{day}</td>
                          <td>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                              <input
                                type="checkbox"
                                checked={!row.closed}
                                disabled={!canEditOrg}
                                onChange={(e) =>
                                  setOpeningHours((prev) => ({
                                    ...prev,
                                    [day]: { ...row, closed: !e.target.checked },
                                  }))
                                }
                              />
                              {row.closed ? 'Closed' : 'Open'}
                            </label>
                          </td>
                          <td>
                            <input
                              type="time"
                              className="input"
                              style={{ width: 130 }}
                              disabled={!canEditOrg || row.closed}
                              value={row.open}
                              onChange={(e) =>
                                setOpeningHours((prev) => ({
                                  ...prev,
                                  [day]: { ...row, open: e.target.value },
                                }))
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="time"
                              className="input"
                              style={{ width: 130 }}
                              disabled={!canEditOrg || row.closed}
                              value={row.close}
                              onChange={(e) =>
                                setOpeningHours((prev) => ({
                                  ...prev,
                                  [day]: { ...row, close: e.target.value },
                                }))
                              }
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeTab === 'till' && (
            <>
              <h3 style={{ margin: 0 }}>Till & Money</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Base Reporting Currency</label>
                  <select className="select" value={baseCurrency} onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)} disabled={!canEditOrg}>
                    <option value="USD">USD ($)</option>
                    <option value="ZWG">ZiG (ZWG)</option>
                  </select>
                </div>
                <div className="field">
                  <label>Shop Exchange Rate (ZiG per 1 USD)</label>
                  <input type="number" step="0.01" min={0.1} className="input mono" value={exchangeRate} onChange={(e) => setExchangeRate(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Company Is VAT Registered</label>
                  <select
                    className="select"
                    value={vatRegistered ? 'yes' : 'no'}
                    onChange={(e) => setVatRegistered(e.target.value === 'yes')}
                    disabled={!canEditOrg}
                  >
                    <option value="yes">Yes — Charge & print VAT</option>
                    <option value="no">No — Non-VAT (hide VAT lines)</option>
                  </select>
                </div>
                <div className="field">
                  <label>VAT Rate (%) {(!vatRegistered || Number(vatRate) === 0) && '· Hidden on receipts'}</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={50}
                    className="input mono"
                    value={vatRate}
                    onChange={(e) => setVatRate(Number(e.target.value))}
                    disabled={!canEditOrg || !vatRegistered}
                  />
                </div>
                <div className="field">
                  <label>Below-Zero Stock Policy</label>
                  <select className="select" value={allowNegativeStock ? 'warn' : 'block'} onChange={(e) => setAllowNegativeStock(e.target.value === 'warn')} disabled={!canEditOrg}>
                    <option value="warn">Warn, but allow sale</option>
                    <option value="block">Block sale if out of stock</option>
                  </select>
                </div>
                <div className="field">
                  <label>Max Cashier Discount (%)</label>
                  <input type="number" min={0} max={100} className="input mono" value={cashierMaxDiscount} onChange={(e) => setCashierMaxDiscount(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Max Manager Discount (%)</label>
                  <input type="number" min={0} max={100} className="input mono" value={managerMaxDiscount} onChange={(e) => setManagerMaxDiscount(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
              </div>
              {(!vatRegistered || Number(vatRate) === 0) && (
                <div className="badge badge-info" style={{ padding: '8px 12px', alignSelf: 'flex-start' }}>
                  Non-VAT mode active: VAT lines, VAT %, and "Tax Invoice" labels are hidden on receipts, invoices, quotes, delivery notes, and BOQs.
                </div>
              )}
              {Array.isArray(cfg.fxRateHistory) && (cfg.fxRateHistory as unknown[]).length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Exchange Rate History (Recent Updates)</div>
                  <div className="table-wrap">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>Date & Time</th>
                          <th className="num">Rate (ZiG / 1 USD)</th>
                          <th>Updated By</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(cfg.fxRateHistory as { date: string; rate: number; updatedBy: string }[]).slice(0, 8).map((r, i) => (
                          <tr key={`${r.date}-${i}`}>
                            <td className="mono">{r.date}</td>
                            <td className="num mono" style={{ fontWeight: 700 }}>{r.rate}</td>
                            <td style={{ textTransform: 'capitalize' }}>{r.updatedBy}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'forecast' && (
            <>
              <h3 style={{ margin: 0 }}>Forecast & Warnings</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Stock Cover Forecast Horizon (Days)</label>
                  <input type="number" min={3} max={180} className="input mono" value={forecastDays} onChange={(e) => setForecastDays(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Overdue Invoice / Bill Warning (Days)</label>
                  <input type="number" min={1} max={180} className="input mono" value={overdueWarnDays} onChange={(e) => setOverdueWarnDays(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
              </div>
            </>
          )}

          {activeTab === 'daily_report' && (
            <>
              <h3 style={{ margin: 0 }}>Daily Report Template</h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                Toggle default sections and add custom report blocks included in your End-of-Day Cash-Up & Manager WhatsApp Summary.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[
                  ['salesByMethod', 'Sales breakdown by payment method (USD Cash, ZiG, EcoCash, Bank, Credit)'],
                  ['tillVariance', 'Shift cash-up variance & cash banked to HQ'],
                  ['expensesSummary', 'Daily operating expenses paid from till'],
                  ['lowStockItems', 'Low-stock hardware items below reorder level'],
                  ['contractorBalances', 'Top overdue contractor credit accounts'],
                ].map(([key, label]) => (
                  <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={!!reportSections[key]}
                      disabled={!canEditOrg}
                      onChange={(e) =>
                        setReportSections((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>
                  Custom Daily Report Sections ({customDailyReports.length})
                </div>
                <div className="table-wrap" style={{ marginBottom: 12 }}>
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Enabled</th>
                        <th>Report Title</th>
                        <th>Data Source</th>
                        <th style={{ textAlign: 'right' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customDailyReports.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <input
                              type="checkbox"
                              checked={r.enabled}
                              disabled={!canEditOrg}
                              onChange={(e) =>
                                setCustomDailyReports((prev) =>
                                  prev.map((x) => (x.id === r.id ? { ...x, enabled: e.target.checked } : x))
                                )
                              }
                            />
                          </td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{r.title}</div>
                            {r.note && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{r.note}</div>}
                          </td>
                          <td>
                            <span className="badge badge-neutral">
                              {r.metric === 'cement_bags'
                                ? 'Cement Bags Sold'
                                : r.metric === 'top_skus'
                                  ? 'Top 5 Selling SKUs'
                                  : r.metric === 'usd_zig_split'
                                    ? 'USD vs ZiG Split'
                                    : r.metric === 'deliveries'
                                      ? 'Deliveries Dispatched'
                                      : r.metric === 'credit_sales'
                                        ? 'Credit Sales Issued'
                                        : 'Custom Note'}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {canEditOrg && (
                              <button
                                type="button"
                                className="btn btn-sm btn-danger-ghost"
                                onClick={() => setCustomDailyReports((prev) => prev.filter((x) => x.id !== r.id))}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {canEditOrg && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr auto', gap: 8, alignItems: 'end' }}>
                    <div>
                      <label className="field-label">New Report Block Title</label>
                      <input className="input" placeholder="e.g. Yard Deliveries Count" value={newReportTitle} onChange={(e) => setNewReportTitle(e.target.value)} />
                    </div>
                    <div>
                      <label className="field-label">Metric Type</label>
                      <select className="input" value={newReportMetric} onChange={(e) => setNewReportMetric(e.target.value as CustomDailyReportBlock['metric'])}>
                        <option value="usd_zig_split">USD vs ZiG Split</option>
                        <option value="cement_bags">Cement Bags Sold</option>
                        <option value="top_skus">Top 5 Selling SKUs</option>
                        <option value="deliveries">Deliveries Dispatched</option>
                        <option value="credit_sales">Credit Sales Issued</option>
                        <option value="custom_note">Custom Note / Checklist</option>
                      </select>
                    </div>
                    <div>
                      <label className="field-label">Note (Optional)</label>
                      <input className="input" placeholder="Optional prompt" value={newReportNote} onChange={(e) => setNewReportNote(e.target.value)} />
                    </div>
                    <button type="button" className="btn btn-secondary" onClick={addCustomReport}>
                      <Plus size={14} /> Add Report
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'receipts' && (
            <>
              <h3 style={{ margin: 0 }}>Receipts & Printer</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Thermal Receipt Paper Width</label>
                  <select className="select" value={String(receiptPaperMm)} onChange={(e) => setReceiptPaperMm(Number(e.target.value))} disabled={!canEditOrg}>
                    <option value="80">80 mm (Standard Thermal)</option>
                    <option value="58">58 mm (Compact Till)</option>
                  </select>
                </div>
                <div className="field">
                  <label>ZIMRA Fiscalization (FDMS)</label>
                  <select className="select" value={fiscalEnabled ? 'on' : 'off'} onChange={(e) => setFiscalEnabled(e.target.value === 'on')} disabled={!canEditOrg}>
                    <option value="on">Enabled (Print Fiscal Device Stamp)</option>
                    <option value="off">Disabled</option>
                  </select>
                </div>
                <div className="field">
                  <label>Fiscal Device ID (FDMS)</label>
                  <input className="input mono" placeholder="e.g. FDMS-ZW-00419" value={fiscalDeviceId} onChange={(e) => setFiscalDeviceId(e.target.value)} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Receipt Footer Line</label>
                  <input className="input" value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} disabled={!canEditOrg} />
                </div>
                <div className="field" style={{ gridColumn: 'span 2' }}>
                  <label>Returns & Exchange Policy</label>
                  <input className="input" value={returnsPolicy} onChange={(e) => setReturnsPolicy(e.target.value)} disabled={!canEditOrg} />
                </div>
              </div>
            </>
          )}

          {activeTab === 'packaging' && (
            <>
              <h3 style={{ margin: 0 }}>Delivery & Yard Packaging</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Standard Local Delivery Fee (USD)</label>
                  <input type="number" step="0.5" min={0} className="input mono" value={deliveryBaseFee} onChange={(e) => setDeliveryBaseFee(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Refundable Pallet / Bulk Bag Deposit (USD)</label>
                  <input type="number" step="0.5" min={0} className="input mono" value={palletDeposit} onChange={(e) => setPalletDeposit(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
                <div className="field" style={{ gridColumn: 'span 2' }}>
                  <label>Default Loading & Packaging Note (Printed on Delivery Notes)</label>
                  <input className="input" value={packagingNote} onChange={(e) => setPackagingNote(e.target.value)} disabled={!canEditOrg} />
                </div>
              </div>
            </>
          )}

          {activeTab === 'alerts' && (
            <>
              <h3 style={{ margin: 0 }}>Alert Levels</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Default Low-Stock Reorder Level (Units)</label>
                  <input type="number" min={1} className="input mono" value={defaultReorderLevel} onChange={(e) => setDefaultReorderLevel(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Contractor Credit Limit Warning (%)</label>
                  <input type="number" min={10} max={100} className="input mono" value={creditAlertPct} onChange={(e) => setCreditAlertPct(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
              </div>
            </>
          )}

          {activeTab === 'payroll_tax' && (
            <>
              <h3 style={{ margin: 0 }}>Payroll & Tax (Statutory & Custom Deductions)</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Standard Monthly Pay Day</label>
                  <input type="number" min={1} max={31} className="input mono" value={defaultPayDay} onChange={(e) => setDefaultPayDay(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Legacy NSSA % (Fallback)</label>
                  <input type="number" step="0.1" min={0} max={20} className="input mono" value={nssaRate} onChange={(e) => setNssaRate(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Legacy AIDS Levy % (Fallback)</label>
                  <input type="number" step="0.1" min={0} max={20} className="input mono" value={aidsLevyRate} onChange={(e) => setAidsLevyRate(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Legacy ZIMDEF % (Fallback)</label>
                  <input type="number" step="0.1" min={0} max={10} className="input mono" value={zimdefRate} onChange={(e) => setZimdefRate(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    Active Taxes & Statutory Deductions ({customDeductions.length})
                  </div>
                  {canEditOrg && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => addCustomDeduction({ name: 'NEC Construction Levy', calcType: 'pct_gross', value: 2, employerOnly: false })}>
                        + NEC Levy 2%
                      </button>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => addCustomDeduction({ name: 'Medical Aid', calcType: 'fixed_usd', value: 35, employerOnly: false })}>
                        + Medical Aid $35
                      </button>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => addCustomDeduction({ name: 'Funeral Cover', calcType: 'fixed_usd', value: 10, employerOnly: false })}>
                        + Funeral Cover $10
                      </button>
                    </div>
                  )}
                </div>

                <div className="table-wrap" style={{ marginBottom: 12 }}>
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>On</th>
                        <th>Deduction / Tax Name</th>
                        <th>Calculation</th>
                        <th style={{ width: 110 }}>Rate / USD</th>
                        <th>Employer Only?</th>
                        <th style={{ textAlign: 'right' }}>Remove</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customDeductions.map((d) => (
                        <tr key={d.id}>
                          <td>
                            <input
                              type="checkbox"
                              checked={d.active}
                              disabled={!canEditOrg}
                              onChange={(e) =>
                                setCustomDeductions((prev) =>
                                  prev.map((x) => (x.id === d.id ? { ...x, active: e.target.checked } : x))
                                )
                              }
                            />
                          </td>
                          <td>
                            <input
                              className="input"
                              value={d.name}
                              disabled={!canEditOrg}
                              onChange={(e) =>
                                setCustomDeductions((prev) =>
                                  prev.map((x) => (x.id === d.id ? { ...x, name: e.target.value } : x))
                                )
                              }
                            />
                          </td>
                          <td>
                            <select
                              className="select"
                              value={d.calcType}
                              disabled={!canEditOrg}
                              onChange={(e) =>
                                setCustomDeductions((prev) =>
                                  prev.map((x) => (x.id === d.id ? { ...x, calcType: e.target.value as CustomPayrollDeduction['calcType'] } : x))
                                )
                              }
                            >
                              <option value="pct_gross">% of Gross Pay</option>
                              <option value="pct_paye">% of PAYE</option>
                              <option value="fixed_usd">Fixed USD Amount</option>
                            </select>
                          </td>
                          <td>
                            <input
                              type="number"
                              step="0.1"
                              min={0}
                              className="input mono"
                              value={d.value}
                              disabled={!canEditOrg}
                              onChange={(e) =>
                                setCustomDeductions((prev) =>
                                  prev.map((x) => (x.id === d.id ? { ...x, value: Number(e.target.value) || 0 } : x))
                                )
                              }
                            />
                          </td>
                          <td>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                              <input
                                type="checkbox"
                                checked={d.employerOnly}
                                disabled={!canEditOrg}
                                onChange={(e) =>
                                  setCustomDeductions((prev) =>
                                    prev.map((x) => (x.id === d.id ? { ...x, employerOnly: e.target.checked } : x))
                                  )
                                }
                              />
                              {d.employerOnly ? 'Employer' : 'Employee'}
                            </label>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {canEditOrg && (
                              <button type="button" className="btn btn-sm btn-danger-ghost" onClick={() => setCustomDeductions((prev) => prev.filter((x) => x.id !== d.id))}>
                                <Trash2 size={13} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {canEditOrg && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 0.7fr auto auto', gap: 8, alignItems: 'end' }}>
                    <div>
                      <label className="field-label">New Tax / Deduction Name</label>
                      <input className="input" placeholder="e.g. Union Dues" value={newDedName} onChange={(e) => setNewDedName(e.target.value)} />
                    </div>
                    <div>
                      <label className="field-label">Calculation Basis</label>
                      <select className="input" value={newDedType} onChange={(e) => setNewDedType(e.target.value as CustomPayrollDeduction['calcType'])}>
                        <option value="pct_gross">% of Gross Pay</option>
                        <option value="pct_paye">% of PAYE</option>
                        <option value="fixed_usd">Fixed USD</option>
                      </select>
                    </div>
                    <div>
                      <label className="field-label">Value</label>
                      <input type="number" step="0.1" min={0} className="input mono" value={newDedVal} onChange={(e) => setNewDedVal(Number(e.target.value))} />
                    </div>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, height: 36 }}>
                      <input type="checkbox" checked={newDedEmployer} onChange={(e) => setNewDedEmployer(e.target.checked)} />
                      Employer
                    </label>
                    <button type="button" className="btn btn-secondary" onClick={() => addCustomDeduction()}>
                      <Plus size={14} /> Add
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'security' && (
            <>
              <h3 style={{ margin: 0 }}>Sign-in & Security</h3>
              <div style={{ fontSize: 13.5, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  Active Workspace: <strong>{activeOrg.name}</strong> ({activeOrg.members.length} team members)
                </div>
                <div>
                  Your Role: <span className="badge badge-info" style={{ textTransform: 'capitalize' }}>{currentRole}</span>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
                  {onNavigate && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('users_roles')}>
                      Manage Users & Roles
                    </button>
                  )}
                  {onNavigate && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('audit_backup')}>
                      View Audit Log & Backup
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={seeding}
                    onClick={async () => {
                      const ok = await onSeedSampleData();
                      if (ok) onNotify('Sample construction inventory and ledger data loaded.');
                    }}
                  >
                    <Database size={14} /> {seeding ? 'Loading...' : 'Load Sample Data'}
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'suppliers_lists' && (
            <>
              <h3 style={{ margin: 0 }}>Suppliers & Lists</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Default Vendor Payment Terms (Days)</label>
                  <input type="number" min={0} max={180} className="input mono" value={defaultSupplierTerms} onChange={(e) => setDefaultSupplierTerms(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
                <div className="field">
                  <label>Default Supplier Lead Time (Days)</label>
                  <input type="number" min={1} max={90} className="input mono" value={defaultLeadDays} onChange={(e) => setDefaultLeadDays(Number(e.target.value))} disabled={!canEditOrg} />
                </div>
              </div>
            </>
          )}

          {activeTab === 'units' && (
            <>
              <h3 style={{ margin: 0 }}>Units of Measure</h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                Add, edit, toggle, or remove construction & hardware units used across Inventory, POS, Quotes, BOQ, and RFQ Matcher.
              </p>

              <div className="table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th style={{ width: 70 }}>Active</th>
                      <th>Unit Name</th>
                      <th style={{ textAlign: 'right', width: 150 }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allUnits.map((u, idx) => {
                      const on = activeUnits.includes(u);
                      const isEditing = editingUnitIdx === idx;
                      return (
                        <tr key={`${u}-${idx}`}>
                          <td>
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={!canEditOrg}
                              onChange={() =>
                                setActiveUnits((prev) =>
                                  on ? prev.filter((x) => x !== u) : [...prev, u]
                                )
                              }
                            />
                          </td>
                          <td>
                            {isEditing ? (
                              <div style={{ display: 'flex', gap: 6, maxWidth: 260 }}>
                                <input
                                  className="input"
                                  value={editingUnitVal}
                                  onChange={(e) => setEditingUnitVal(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      commitEditUnit(idx);
                                    }
                                  }}
                                />
                                <button type="button" className="btn btn-sm btn-primary" onClick={() => commitEditUnit(idx)}>
                                  OK
                                </button>
                              </div>
                            ) : (
                              <span style={{ fontWeight: 600 }}>{u}</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {canEditOrg && !isEditing && (
                              <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-secondary"
                                  onClick={() => {
                                    setEditingUnitIdx(idx);
                                    setEditingUnitVal(u);
                                  }}
                                >
                                  <Edit3 size={12} /> Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-danger-ghost"
                                  disabled={allUnits.length <= 1}
                                  onClick={() => removeUnit(u)}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {canEditOrg && (
                <div style={{ display: 'flex', gap: 8, maxWidth: 380 }}>
                  <input
                    className="input"
                    placeholder="Add custom unit (e.g. pallet, tonne, bundle)..."
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addUnit();
                      }
                    }}
                  />
                  <button type="button" className="btn btn-secondary" onClick={addUnit}>
                    <Plus size={14} /> Add Unit
                  </button>
                </div>
              )}
            </>
          )}

          {activeTab === 'month_lock' && (
            <>
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Lock size={17} color="#d45d1e" /> Month-End Lock
              </h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                Prevent staff from posting, editing, or voiding sales, bills, expenses, payroll, or journals on or before your closed period date.
              </p>
              <div style={{ maxWidth: 280 }}>
                <label className="field-label">Lock Books Up To & Including</label>
                <input
                  type="date"
                  className="input mono"
                  value={lockDate}
                  onChange={(e) => setLockDate(e.target.value)}
                  disabled={!canEditOrg}
                />
              </div>
            </>
          )}

          {canEditOrg && activeTab !== 'security' && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={15} /> {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          )}
        </div>
      </form>
    </div>
  );
};
