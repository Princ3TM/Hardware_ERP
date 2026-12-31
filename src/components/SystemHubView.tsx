import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  ActivityLog,
  NavTab,
  Organization,
  ShopSettings,
  UserRole,
} from '../types';
import {
  applyBrandColor,
  applyUiCustomisation,
  loadDevicePrefs,
  processShopLogo,
  saveDevicePrefs,
  type DeviceDisplayPrefs,
} from '../utils/theme';
import { ConfirmDialog } from './ConfirmDialog';
import { HardwareLoader, type LoadingVariant } from './HardwareLoader';

interface SystemHubViewProps {
  mode: 'active_modules' | 'customisation' | 'users_roles' | 'audit_backup';
  settings: ShopSettings;
  activeOrg: Organization;
  currentRole: UserRole;
  activityLogs: ActivityLog[];
  backupPayload: Record<string, unknown>;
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
  onNavigate: (tab: NavTab) => void;
  onNotify: (msg: string) => void;
}

const MODULE_DEFINITIONS = [
  { key: 'pos', label: 'Point of Sale (Till)', desc: 'Fast counter checkout, Top 20 frequent items, split USD/ZiG payments, WhatsApp receipts' },
  { key: 'inventory', label: 'Inventory & Stock Control', desc: 'Multi-branch stock, stock take, inter-branch transfers, bulk pack unpacking, barcode labels' },
  { key: 'sales', label: 'Sales & Invoicing', desc: 'Customers, quotes, invoices, recurring invoices, payments received, credit notes' },
  { key: 'purchases', label: 'Purchases & Accounts Payable', desc: 'Vendors, expenses, recurring bills, purchase orders, vendor bills, vendor credits' },
  { key: 'boq', label: 'Estimating, BOQ & Quote Photo Scanner', desc: 'Construction Bill of Quantities builder, material calculators, and quote photo matcher' },
  { key: 'banking', label: 'Banking & Till Cash-Ups', desc: 'USD/ZiG cash tills, Nostro bank accounts, FX conversions, reconciliation, shift cash-ups' },
  { key: 'staff_payroll', label: 'Staff & Payroll', desc: 'Staff roster, daily attendance register, salary advances & loans, statutory payroll' },
  { key: 'accounting', label: 'Accounting & Financial Reports', desc: 'Books check, P&L, Balance Sheet, Trial Balance, ZIMRA VAT201, Chart of Accounts & GL' },
];

const PERMISSIONS = [
  { id: 'pos_sell', label: 'Process POS Sales' },
  { id: 'big_discount', label: 'Apply >5% Discount' },
  { id: 'void_return', label: 'Void / Return Sale' },
  { id: 'view_cost', label: 'View Cost & Margin' },
  { id: 'edit_inventory', label: 'Edit Inventory & Stock Take' },
  { id: 'manage_bills', label: 'Manage Bills & Expenses' },
  { id: 'post_payroll', label: 'Post Payroll' },
  { id: 'edit_settings', label: 'Edit Settings & Lock Months' },
];

interface CustomRoleDef {
  id: string;
  name: string;
  baseRole: UserRole;
  description: string;
  permissions: string[];
  builtIn?: boolean;
}

interface ApprovalCode {
  id: string;
  name: string;
  role: string;
  pin: string;
  active: boolean;
}

const DEFAULT_ROLES: CustomRoleDef[] = [
  {
    id: 'role-owner',
    name: 'Owner / MD',
    baseRole: 'owner',
    description: 'Full access to all branches, accounting, payroll, settings, and users',
    permissions: PERMISSIONS.map((p) => p.id),
    builtIn: true,
  },
  {
    id: 'role-manager',
    name: 'Accountant / branch manager',
    baseRole: 'manager',
    description: 'Back-office, inventory, stock take, bills, payroll, and till overrides',
    permissions: ['pos_sell', 'big_discount', 'void_return', 'view_cost', 'edit_inventory', 'manage_bills', 'post_payroll'],
    builtIn: true,
  },
  {
    id: 'role-accountant',
    name: 'Accountant',
    baseRole: 'accountant',
    description: 'Books, banking, bills, VAT201, payroll view, and financial reports',
    permissions: ['view_cost', 'manage_bills', 'post_payroll'],
    builtIn: true,
  },
  {
    id: 'role-cashier',
    name: 'Till operator',
    baseRole: 'cashier',
    description: 'POS counter checkout, sales receipts, quotes, and daily cash-up',
    permissions: ['pos_sell'],
    builtIn: true,
  },
  {
    id: 'role-stock',
    name: 'Stock controller',
    baseRole: 'manager',
    description: 'Multi-branch stock counts, transfers, receiving POs, and breakage logs',
    permissions: ['edit_inventory'],
    builtIn: true,
  },
];

const ROLE_DISPLAY: Record<UserRole, string> = {
  owner: 'Owner / MD',
  manager: 'Accountant / branch manager',
  accountant: 'Accountant',
  cashier: 'Till operator',
};

export const SystemHubView: React.FC<SystemHubViewProps> = ({
  mode,
  settings,
  activeOrg,
  currentRole,
  activityLogs,
  backupPayload,
  onSaveSettings,
  onCreateOrganization,
  onInviteMember,
  onUpdateMemberRole,
  onNavigate,
  onNotify,
}) => {
  const canEdit = currentRole === 'owner' || currentRole === 'manager';
  const cfg = (settings.erpConfig || {}) as Record<string, unknown>;

  // Active Modules state
  const currentModules: Record<string, boolean> = useMemo(() => {
    const base: Record<string, boolean> = {};
    for (const m of MODULE_DEFINITIONS) {
      base[m.key] = settings.activeModules?.[m.key] ?? true;
    }
    return base;
  }, [settings.activeModules]);

  // Customisation state (Screenshots 2 & 3)
  const [uiStyle, setUiStyle] = useState<'modern' | 'classic'>(
    cfg.uiStyle === 'classic' ? 'classic' : 'modern'
  );
  const [devicePrefs, setDevicePrefs] = useState<DeviceDisplayPrefs>(() => loadDevicePrefs());
  const savedAnim = (cfg.animations || {}) as {
    website?: boolean;
    tillAndBackoffice?: boolean;
    movingDashboards?: boolean;
  };
  const [animWebsite, setAnimWebsite] = useState(savedAnim.website ?? true);
  const [animUi, setAnimUi] = useState(savedAnim.tillAndBackoffice ?? true);
  const [animDash, setAnimDash] = useState(savedAnim.movingDashboards ?? true);
  const [loadingAnim, setLoadingAnim] = useState<LoadingVariant>(
    cfg.loadingAnimation === 'saw_gear' || cfg.loadingAnimation === 'classic_spinner'
      ? cfg.loadingAnimation
      : 'brick_crane'
  );

  const [brandColor, setBrandColor] = useState(settings.brandColor || '#d45d1e');
  const [logoDataUrl, setLogoDataUrl] = useState(settings.logoDataUrl || '');
  const [receiptPaperMm, setReceiptPaperMm] = useState(settings.receiptPaperMm ?? 80);
  const [returnsPolicy, setReturnsPolicy] = useState(settings.returnsPolicy || '');
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter || '');
  const [saving, setSaving] = useState(false);

  // Users & roles state (Screenshot 1)
  const [urTab, setUrTab] = useState<'users' | 'roles' | 'matrix' | 'pins'>('users');
  const [addLoginModal, setAddLoginModal] = useState(false);
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<UserRole>('cashier');
  const [editUserEmail, setEditUserEmail] = useState<string | null>(null);
  const [editUserRole, setEditUserRole] = useState<UserRole>('cashier');
  const [editUserActive, setEditUserActive] = useState(true);
  const [overrideTargetEmail, setOverrideTargetEmail] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{ email: string; name: string; role: UserRole } | null>(null);

  const [customRoles, setCustomRoles] = useState<CustomRoleDef[]>(
    () => (cfg.customRoles as CustomRoleDef[]) || DEFAULT_ROLES
  );
  const [addRoleModal, setAddRoleModal] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [roleBase, setRoleBase] = useState<UserRole>('manager');
  const [roleDesc, setRoleDesc] = useState('');

  const [memberOverrides, setMemberOverrides] = useState<Record<string, Record<string, boolean>>>(
    () => (cfg.memberOverrides as Record<string, Record<string, boolean>>) || {}
  );

  const [approvalCodes, setApprovalCodes] = useState<ApprovalCode[]>(
    () =>
      (cfg.approvalCodes as ApprovalCode[]) || [
        { id: 'pin-owner', name: 'Shop Owner', role: 'Owner / MD', pin: '2468', active: true },
      ]
  );
  const [showPins, setShowPins] = useState(false);
  const [pinName, setPinName] = useState('');
  const [pinRole, setPinRole] = useState('Manager');
  const [pinCode, setPinCode] = useState('');

  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgAddr, setNewOrgAddr] = useState('');

  // Audit search + date preset + pagination (Item 35)
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPreset, setAuditPreset] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [auditPage, setAuditPage] = useState(1);

  const persistErpConfig = async (patch: Record<string, unknown>, msg?: string) => {
    const { id: _id, ownerId: _o, ...rest } = settings;
    const ok = await onSaveSettings({
      ...rest,
      erpConfig: {
        ...cfg,
        ...patch,
      },
    });
    if (ok && msg) onNotify(msg);
    return ok;
  };

  const handleToggleModule = async (key: string) => {
    if (!canEdit) return;
    const nextModules = { ...currentModules, [key]: !currentModules[key] };
    const { id: _id, ownerId: _o, ...rest } = settings;
    const ok = await onSaveSettings({ ...rest, activeModules: nextModules });
    if (ok) onNotify(`${nextModules[key] ? 'Enabled' : 'Hidden'} module in sidebar.`);
  };

  const updateDevicePref = (patch: Partial<DeviceDisplayPrefs>) => {
    const next = { ...devicePrefs, ...patch };
    setDevicePrefs(next);
    saveDevicePrefs(next);
    applyUiCustomisation(settings, next);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await processShopLogo(file);
      setLogoDataUrl(res.logoDataUrl);
      if (res.extractedHex) {
        setBrandColor(res.extractedHex);
        applyBrandColor(res.extractedHex);
        onNotify(`Extracted brand colour ${res.extractedHex} from your logo.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not process logo.');
    }
    e.target.value = '';
  };

  const handleSaveCustomisation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const nextCfg = {
      ...cfg,
      uiStyle,
      animations: {
        website: animWebsite,
        tillAndBackoffice: animUi,
        movingDashboards: animDash,
      },
      loadingAnimation: loadingAnim,
    };
    const { id: _id, ownerId: _o, ...rest } = settings;
    const ok = await onSaveSettings({
      ...rest,
      brandColor,
      logoDataUrl: logoDataUrl || undefined,
      receiptPaperMm: receiptPaperMm === 58 ? 58 : 80,
      returnsPolicy: returnsPolicy.trim() || undefined,
      receiptFooter: receiptFooter.trim() || undefined,
      erpConfig: nextCfg,
    });
    setSaving(false);
    if (ok) {
      applyUiCustomisation({ brandColor, erpConfig: nextCfg }, devicePrefs);
      onNotify('Saved style, animations, loader, logo, and receipt layout.');
    }
  };

  const handleDownloadUsersReport = () => {
    const rows = [
      ['Name', 'Login', 'Role', 'Status', 'Overrides'],
      ...activeOrg.members.map((m) => [
        m.name,
        m.email,
        ROLE_DISPLAY[m.role] || m.role,
        m.active ? 'Active' : 'Disabled',
        String(Object.keys(memberOverrides[m.email] || {}).length),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `users-and-roles-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Downloaded Users & Roles CSV report.');
  };

  const handleDownloadBackup = () => {
    const json = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        organization: activeOrg.name,
        ...backupPayload,
      },
      null,
      2
    );
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `buildforge-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Downloaded full company JSON backup.');
  };

  if (mode === 'active_modules') {
    return (
      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Sliders size={18} color="#d45d1e" />
            <div>
              <h3 style={{ margin: 0 }}>Active Modules</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Turn ERP modules on or off to dynamically show or hide sidebar sections
              </div>
            </div>
          </div>
        </div>
        <div className="panel-body">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 12 }}>
            {MODULE_DEFINITIONS.map((m) => {
              const enabled = currentModules[m.key];
              return (
                <div
                  key={m.key}
                  style={{
                    border: `1.5px solid ${enabled ? 'var(--accent)' : 'var(--border)'}`,
                    borderRadius: 10,
                    padding: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    background: enabled ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 14 }}>{m.label}</strong>
                    <button
                      type="button"
                      disabled={!canEdit}
                      className={`btn btn-sm ${enabled ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => handleToggleModule(m.key)}
                    >
                      {enabled ? 'Active' : 'Disabled'}
                    </button>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                    {m.desc}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'customisation') {
    return (
      <form onSubmit={handleSaveCustomisation} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 24, letterSpacing: '-0.02em' }}>Customisation</h2>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Colours, style, animations, loaders, and the wording on every screen
            </div>
          </div>
          <button type="submit" className="btn btn-primary" disabled={!canEdit || saving}>
            {saving ? 'Saving...' : 'Save Customisation'}
          </button>
        </div>

        {/* Row 1: Style + This Device Display (matching Screenshot 2) */}
        <div className="grid-2">
          <div className="panel" style={{ marginBottom: 0 }}>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h3 style={{ margin: 0 }}>Style</h3>
              {(
                [
                  ['modern', 'Modern', 'Rounded cards, soft elevation, spacious layout'],
                  ['classic', 'Classic', 'Sharp corners, flat crisp borders, utilitarian look'],
                ] as const
              ).map(([val, title, desc]) => (
                <label
                  key={val}
                  style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: canEdit ? 'pointer' : 'default' }}
                >
                  <input
                    type="radio"
                    name="uiStyle"
                    checked={uiStyle === val}
                    disabled={!canEdit}
                    onChange={() => {
                      setUiStyle(val);
                      document.documentElement.dataset.style = val;
                    }}
                    style={{ marginTop: 3, accentColor: 'var(--accent)', width: 17, height: 17 }}
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{title}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="panel" style={{ marginBottom: 0 }}>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h3 style={{ margin: 0 }}>This device display</h3>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Theme</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['light', 'Light'],
                      ['dark', 'Dark (yard / night shifts)'],
                    ] as const
                  ).map(([t, label]) => {
                    const active = devicePrefs.theme === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => updateDevicePref({ theme: t })}
                        className="btn"
                        style={{
                          border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                          background: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: '50%',
                            border: `2px solid ${active ? 'var(--accent)' : 'var(--text-muted)'}`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {active && <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }} />}
                        </span>
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Density</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['comfortable', 'Comfortable'],
                      ['compact', 'Compact'],
                    ] as const
                  ).map(([d, label]) => {
                    const active = devicePrefs.density === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => updateDevicePref({ density: d })}
                        className="btn"
                        style={{
                          border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                          background: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: '50%',
                            border: `2px solid ${active ? 'var(--accent)' : 'var(--text-muted)'}`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {active && <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }} />}
                        </span>
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                Saved on this device only. Compact mode tightens back-office tables while keeping Till buttons large.
              </div>
            </div>
          </div>
        </div>

        {/* Row 2: Animations (matching Screenshot 3) + Hardware Loading Animations */}
        <div className="grid-2">
          <div className="panel" style={{ marginBottom: 0 }}>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <h3 style={{ margin: '0 0 4px' }}>Animations</h3>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  Short, light movements: sections fading in as you scroll, product tiles responding, buttons pressing in. Devices set to reduce motion never see them.
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={animWebsite}
                  disabled={!canEdit}
                  onChange={(e) => setAnimWebsite(e.target.checked)}
                  style={{ width: 18, height: 18, accentColor: 'var(--accent)' }}
                />
                Animations on the website / catalogue
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={animUi}
                  disabled={!canEdit}
                  onChange={(e) => {
                    setAnimUi(e.target.checked);
                    document.documentElement.dataset.animUi = e.target.checked ? 'on' : 'off';
                  }}
                  style={{ width: 18, height: 18, accentColor: 'var(--accent)' }}
                />
                Animations in the till and back office
              </label>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={animDash}
                  disabled={!canEdit}
                  onChange={(e) => {
                    setAnimDash(e.target.checked);
                    document.documentElement.dataset.animDash = e.target.checked ? 'on' : 'off';
                  }}
                  style={{ width: 18, height: 18, marginTop: 2, accentColor: 'var(--accent)' }}
                />
                <span>
                  Moving dashboards: boxes rise in one after another, numbers count up, charts grow (back-office screens only, never the till)
                </span>
              </label>
            </div>
          </div>

          <div className="panel" style={{ marginBottom: 0 }}>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <h3 style={{ margin: '0 0 4px' }}>Loading Animations</h3>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Choose the loading indicator shown when switching heavy modules (includes 2 hardware & construction animations).
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                {(
                  [
                    ['brick_crane', 'Brick & Crane Builder'],
                    ['saw_gear', 'Blueprint Gear & Saw'],
                    ['classic_spinner', 'Classic Spinner'],
                  ] as const
                ).map(([v, label]) => {
                  const active = loadingAnim === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => {
                        setLoadingAnim(v);
                        document.documentElement.dataset.loader = v;
                      }}
                      style={{
                        border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                        borderRadius: 10,
                        background: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                        padding: 10,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 4,
                        color: 'var(--text-primary)',
                      }}
                    >
                      <HardwareLoader variant={v} label="" compact />
                      <span style={{ fontSize: 12, fontWeight: 700, textAlign: 'center' }}>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Row 3: Brand Logo, Colour & Receipt Wording */}
        <div className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-header">
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Palette size={17} color="var(--accent)" /> Brand Logo, Colour & Receipt Wording
            </h3>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <div>
                <label className="field-label">Shop Logo</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {logoDataUrl ? (
                    <img src={logoDataUrl} alt="Logo" style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover', border: '1px solid var(--border)' }} />
                  ) : (
                    <div style={{ width: 52, height: 52, borderRadius: 10, background: brandColor, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>
                      {settings.shopName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    <Upload size={14} /> Upload Logo
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleLogoUpload} disabled={!canEdit} />
                  </label>
                </div>
              </div>
              <div>
                <label className="field-label">Accent Brand Colour</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="color"
                    value={brandColor}
                    onChange={(e) => {
                      setBrandColor(e.target.value);
                      applyBrandColor(e.target.value);
                    }}
                    disabled={!canEdit}
                    style={{ width: 44, height: 36, border: 'none', cursor: 'pointer', background: 'transparent' }}
                  />
                  <input className="input mono" value={brandColor} onChange={(e) => setBrandColor(e.target.value)} disabled={!canEdit} />
                </div>
              </div>
              <div>
                <label className="field-label">Receipt Thermal Paper Width</label>
                <select className="input" value={String(receiptPaperMm)} onChange={(e) => setReceiptPaperMm(Number(e.target.value))} disabled={!canEdit}>
                  <option value="80">80 mm (Standard Thermal)</option>
                  <option value="58">58 mm (Compact Till)</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label className="field-label">Receipt Returns Policy</label>
                <input className="input" value={returnsPolicy} onChange={(e) => setReturnsPolicy(e.target.value)} disabled={!canEdit} />
              </div>
              <div>
                <label className="field-label">Receipt Footer Message</label>
                <input className="input" value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} disabled={!canEdit} />
              </div>
            </div>
          </div>
        </div>
      </form>
    );
  }

  if (mode === 'users_roles') {
    const activeLogins = activeOrg.members.filter((m) => m.active).length;
    const overrideCount = Object.values(memberOverrides).reduce(
      (sum, rec) => sum + Object.keys(rec || {}).length,
      0
    );

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Header matching Screenshot 1 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 26, letterSpacing: '-0.02em' }}>Users & roles</h2>
            <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
              Who can sign in, their role, permissions, and manager approval codes
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {currentRole === 'owner' && (
              <>
                <button type="button" className="btn btn-primary" onClick={() => setAddLoginModal(true)}>
                  <Plus size={15} /> Add login
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setAddRoleModal(true)}>
                  <Plus size={15} /> Add role
                </button>
              </>
            )}
            <button type="button" className="btn btn-secondary" onClick={handleDownloadUsersReport}>
              <Download size={14} /> Download report
            </button>
          </div>
        </div>

        {/* 3 KPI Cards matching Screenshot 1 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div className="kpi-card">
            <div className="kpi-label">Active Logins</div>
            <div className="kpi-value">{activeLogins}</div>
            <div className="kpi-sub">{activeOrg.members.length} total accounts</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Roles</div>
            <div className="kpi-value">{customRoles.length}</div>
            <div className="kpi-sub">permission groups</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Overrides</div>
            <div className="kpi-value">{overrideCount}</div>
            <div className="kpi-sub">per-person permission changes</div>
          </div>
        </div>

        {/* 4 Tabs Panel matching Screenshot 1 */}
        <div className="panel" style={{ marginBottom: 0 }}>
          <div
            style={{
              display: 'flex',
              gap: 6,
              padding: '0 16px',
              borderBottom: '1px solid var(--border)',
              flexWrap: 'wrap',
            }}
          >
            {(
              [
                ['users', `Users (${activeOrg.members.length})`],
                ['roles', `Roles (${customRoles.length})`],
                ['matrix', 'Who can do what'],
                ['pins', 'Manager approval codes'],
              ] as const
            ).map(([k, label]) => {
              const active = urTab === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setUrTab(k)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderBottom: `2.5px solid ${active ? 'var(--accent)' : 'transparent'}`,
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    fontWeight: active ? 700 : 500,
                    fontSize: 13.5,
                    padding: '12px 12px',
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {urTab === 'users' && (
            <div className="table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Login</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Last Signed In</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {activeOrg.members.map((m) => {
                    const isOwnerRow = m.uid === activeOrg.ownerId;
                    const oCount = Object.keys(memberOverrides[m.email] || {}).length;
                    return (
                      <tr key={m.email}>
                        <td style={{ fontWeight: 700 }}>{m.name}</td>
                        <td className="mono" style={{ fontSize: 12.5 }}>{m.email}</td>
                        <td>
                          {ROLE_DISPLAY[m.role] || m.role}
                          {oCount > 0 && (
                            <span className="badge badge-info" style={{ marginLeft: 6 }}>
                              {oCount} override{oCount === 1 ? '' : 's'}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={`badge ${m.active ? 'badge-success' : 'badge-neutral'}`}>
                            {m.active ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                          {isOwnerRow ? 'Today' : activeOrg.updatedAt?.slice(0, 10) || '—'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              disabled={currentRole !== 'owner'}
                              onClick={() => {
                                setEditUserEmail(m.email);
                                setEditUserRole(m.role);
                                setEditUserActive(m.active);
                              }}
                            >
                              Edit
                            </button>
                            {!isOwnerRow && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-secondary"
                                  disabled={currentRole !== 'owner'}
                                  onClick={() => setOverrideTargetEmail(m.email)}
                                >
                                  Overrides
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                                  disabled={currentRole !== 'owner'}
                                  onClick={() => setRemoveTarget({ email: m.email, name: m.name, role: m.role })}
                                >
                                  Remove
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {urTab === 'roles' && (
            <div className="table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Role Name</th>
                    <th>Base Access</th>
                    <th>Description</th>
                    <th className="num">Permissions</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {customRoles.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 700 }}>{r.name}</td>
                      <td><span className="badge badge-neutral" style={{ textTransform: 'capitalize' }}>{r.baseRole}</span></td>
                      <td style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{r.description}</td>
                      <td className="num mono">{r.permissions.length} / {PERMISSIONS.length}</td>
                      <td style={{ textAlign: 'right' }}>
                        {!r.builtIn && currentRole === 'owner' ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger-ghost"
                            onClick={async () => {
                              const next = customRoles.filter((x) => x.id !== r.id);
                              setCustomRoles(next);
                              await persistErpConfig({ customRoles: next }, `Removed role "${r.name}".`);
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        ) : (
                          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Built-in</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {urTab === 'matrix' && (
            <div className="table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Permission</th>
                    {customRoles.map((r) => (
                      <th key={r.id} style={{ textAlign: 'center' }}>{r.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PERMISSIONS.map((perm) => (
                    <tr key={perm.id}>
                      <td style={{ fontWeight: 600 }}>{perm.label}</td>
                      {customRoles.map((r) => {
                        const checked = r.permissions.includes(perm.id);
                        return (
                          <td key={`${r.id}-${perm.id}`} style={{ textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={currentRole !== 'owner' || r.baseRole === 'owner'}
                              onChange={async () => {
                                const nextRoles = customRoles.map((cr) =>
                                  cr.id === r.id
                                    ? {
                                        ...cr,
                                        permissions: checked
                                          ? cr.permissions.filter((p) => p !== perm.id)
                                          : [...cr.permissions, perm.id],
                                      }
                                    : cr
                                );
                                setCustomRoles(nextRoles);
                                await persistErpConfig({ customRoles: nextRoles }, 'Updated permission matrix.');
                              }}
                              style={{ accentColor: 'var(--accent)', width: 16, height: 16 }}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {urTab === 'pins' && (
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Used at the POS till to approve over-limit discounts, voids, and returns.
                </div>
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowPins((v) => !v)}>
                  {showPins ? <EyeOff size={14} /> : <Eye size={14} />} {showPins ? 'Hide PINs' : 'Show PINs'}
                </button>
              </div>
              <div className="table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Manager / Approver</th>
                      <th>Role</th>
                      <th>PIN Code</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {approvalCodes.map((c) => (
                      <tr key={c.id}>
                        <td style={{ fontWeight: 700 }}>{c.name}</td>
                        <td>{c.role}</td>
                        <td className="mono" style={{ fontWeight: 700, letterSpacing: '0.18em' }}>
                          {showPins ? c.pin : '••••'}
                        </td>
                        <td><span className={`badge ${c.active ? 'badge-success' : 'badge-neutral'}`}>{c.active ? 'Active' : 'Revoked'}</span></td>
                        <td style={{ textAlign: 'right' }}>
                          {currentRole === 'owner' && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              onClick={async () => {
                                const next = approvalCodes.map((x) =>
                                  x.id === c.id ? { ...x, active: !x.active } : x
                                );
                                setApprovalCodes(next);
                                await persistErpConfig({ approvalCodes: next }, `Updated approval code for ${c.name}.`);
                              }}
                            >
                              {c.active ? 'Revoke' : 'Restore'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {currentRole === 'owner' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 0.8fr auto', gap: 8, alignItems: 'end' }}>
                  <div>
                    <label className="field-label">Approver Name</label>
                    <input className="input" placeholder="e.g. Branch Manager" value={pinName} onChange={(e) => setPinName(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Role</label>
                    <input className="input" value={pinRole} onChange={(e) => setPinRole(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">4–6 Digit PIN</label>
                    <input className="input mono" placeholder="e.g. 4812" maxLength={6} value={pinCode} onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ''))} />
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={async () => {
                      if (!pinName.trim() || pinCode.length < 4) {
                        onNotify('Enter a name and a 4–6 digit PIN.');
                        return;
                      }
                      const next = [
                        ...approvalCodes,
                        { id: `pin-${Date.now()}`, name: pinName.trim(), role: pinRole.trim() || 'Manager', pin: pinCode, active: true },
                      ];
                      setApprovalCodes(next);
                      setPinName('');
                      setPinCode('');
                      await persistErpConfig({ approvalCodes: next }, `Added manager approval code.`);
                    }}
                  >
                    <KeyRound size={14} /> Add PIN
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Multi-Tenant Companies Card */}
        <div className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-header">
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Building2 size={17} color="var(--accent)" /> Multi-Tenant Companies
            </h3>
          </div>
          <form
            className="panel-body"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newOrgName.trim()) return;
              const ok = await onCreateOrganization(newOrgName, newOrgAddr);
              if (ok) {
                onNotify(`Created organization ${newOrgName}.`);
                setNewOrgName('');
                setNewOrgAddr('');
              }
            }}
            style={{ display: 'grid', gridTemplateColumns: '1.3fr 1.3fr auto', gap: 10, alignItems: 'end' }}
          >
            <div>
              <label className="field-label">New Company Name</label>
              <input className="input" required placeholder="e.g. Bulawayo Timber & Steel" value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} />
            </div>
            <div>
              <label className="field-label">Address</label>
              <input className="input" placeholder="Street & City" value={newOrgAddr} onChange={(e) => setNewOrgAddr(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary">Create Workspace</button>
          </form>
        </div>

        {/* Add Login Modal */}
        {addLoginModal && (
          <div className="modal-backdrop" onClick={() => setAddLoginModal(false)}>
            <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <UserPlus size={17} /> Add Staff Login
                </h3>
                <button className="btn btn-sm" onClick={() => setAddLoginModal(false)}>Close</button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!invName.trim() || !invEmail.trim()) return;
                  const ok = await onInviteMember(invName, invEmail, invRole);
                  if (ok) {
                    onNotify(`Invited ${invName} (${invEmail}) as ${invRole}.`);
                    setInvName('');
                    setInvEmail('');
                    setAddLoginModal(false);
                  }
                }}
              >
                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <label className="field-label">Staff Name</label>
                    <input className="input" required value={invName} onChange={(e) => setInvName(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Google Email Login</label>
                    <input type="email" className="input" required placeholder="staff@email.com" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Role</label>
                    <select className="input" value={invRole} onChange={(e) => setInvRole(e.target.value as UserRole)}>
                      <option value="cashier">Till operator (Cashier)</option>
                      <option value="accountant">Accountant</option>
                      <option value="manager">Accountant / branch manager</option>
                    </select>
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setAddLoginModal(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary">Send Invite</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit User Modal */}
        {editUserEmail && (
          <div className="modal-backdrop" onClick={() => setEditUserEmail(null)}>
            <div className="modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3 style={{ margin: 0 }}>Edit User — {editUserEmail}</h3>
                <button className="btn btn-sm" onClick={() => setEditUserEmail(null)}>Close</button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await onUpdateMemberRole(editUserEmail, editUserRole, editUserActive);
                  if (ok) {
                    onNotify(`Updated access for ${editUserEmail}.`);
                    setEditUserEmail(null);
                  }
                }}
              >
                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <label className="field-label">Role</label>
                    <select className="input" value={editUserRole} onChange={(e) => setEditUserRole(e.target.value as UserRole)}>
                      <option value="owner">Owner / MD</option>
                      <option value="manager">Accountant / branch manager</option>
                      <option value="accountant">Accountant</option>
                      <option value="cashier">Till operator</option>
                    </select>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                    <input type="checkbox" checked={editUserActive} onChange={(e) => setEditUserActive(e.target.checked)} />
                    Account Active
                  </label>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setEditUserEmail(null)}>Cancel</button>
                  <button type="submit" className="btn btn-primary">Save</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Add Custom Role Modal */}
        {addRoleModal && (
          <div className="modal-backdrop" onClick={() => setAddRoleModal(false)}>
            <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3 style={{ margin: 0 }}>Add Permission Group / Role</h3>
                <button className="btn btn-sm" onClick={() => setAddRoleModal(false)}>Close</button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!roleName.trim()) return;
                  const next = [
                    ...customRoles,
                    {
                      id: `role-${Date.now()}`,
                      name: roleName.trim(),
                      baseRole: roleBase,
                      description: roleDesc.trim() || 'Custom role',
                      permissions: roleBase === 'cashier' ? ['pos_sell'] : ['edit_inventory'],
                    },
                  ];
                  setCustomRoles(next);
                  setRoleName('');
                  setRoleDesc('');
                  setAddRoleModal(false);
                  await persistErpConfig({ customRoles: next }, `Created role "${roleName.trim()}".`);
                }}
              >
                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <label className="field-label">Role Name</label>
                    <input className="input" required placeholder="e.g. Yard Supervisor" value={roleName} onChange={(e) => setRoleName(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Base Security Level</label>
                    <select className="input" value={roleBase} onChange={(e) => setRoleBase(e.target.value as UserRole)}>
                      <option value="cashier">Cashier (Till only)</option>
                      <option value="accountant">Accountant</option>
                      <option value="manager">Manager</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Description</label>
                    <input className="input" placeholder="Short summary" value={roleDesc} onChange={(e) => setRoleDesc(e.target.value)} />
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setAddRoleModal(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary">Create Role</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Per-User Overrides Modal */}
        {overrideTargetEmail && (
          <div className="modal-backdrop" onClick={() => setOverrideTargetEmail(null)}>
            <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3 style={{ margin: 0 }}>Permission Overrides — {overrideTargetEmail}</h3>
                <button className="btn btn-sm" onClick={() => setOverrideTargetEmail(null)}>Close</button>
              </div>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {PERMISSIONS.map((perm) => {
                  const userMap = memberOverrides[overrideTargetEmail] || {};
                  const val = userMap[perm.id];
                  return (
                    <div key={perm.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 13 }}>{perm.label}</span>
                      <select
                        className="select"
                        style={{ width: 130, fontSize: 12 }}
                        value={val === undefined ? 'default' : val ? 'allow' : 'deny'}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setMemberOverrides((prev) => {
                            const cur = { ...(prev[overrideTargetEmail] || {}) };
                            if (nextVal === 'default') delete cur[perm.id];
                            else cur[perm.id] = nextVal === 'allow';
                            return { ...prev, [overrideTargetEmail]: cur };
                          });
                        }}
                      >
                        <option value="default">Role Default</option>
                        <option value="allow">Always Allow</option>
                        <option value="deny">Deny</option>
                      </select>
                    </div>
                  );
                })}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setOverrideTargetEmail(null)}>Cancel</button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    await persistErpConfig({ memberOverrides }, `Saved overrides for ${overrideTargetEmail}.`);
                    setOverrideTargetEmail(null);
                  }}
                >
                  Save Overrides
                </button>
              </div>
            </div>
          </div>
        )}

        <ConfirmDialog
          open={!!removeTarget}
          title="Disable / Remove Staff Login?"
          message={removeTarget ? `This will disable sign-in access for ${removeTarget.name} (${removeTarget.email}).` : ''}
          confirmLabel="Disable Login"
          danger
          onConfirm={async () => {
            if (removeTarget) {
              const ok = await onUpdateMemberRole(removeTarget.email, removeTarget.role, false);
              if (ok) onNotify(`Disabled login for ${removeTarget.name}.`);
            }
            setRemoveTarget(null);
          }}
          onCancel={() => setRemoveTarget(null)}
        />
      </div>
    );
  }

  // mode === 'audit_backup' with date presets + pagination (Item 35)
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + '01';
  const filteredLogs = activityLogs.filter((l) => {
    const d = l.timestamp.slice(0, 10);
    if (auditPreset === 'today' && d !== today) return false;
    if (auditPreset === 'week' && d < weekAgo) return false;
    if (auditPreset === 'month' && d < monthStart) return false;
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      l.actorName.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.reference.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  });
  const PAGE_SIZE = 25;
  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(auditPage, totalPages);
  const pageLogs = filteredLogs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldCheck size={18} color="#d45d1e" />
            <div>
              <h3 style={{ margin: 0 }}>Full Company Backup & Migration</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Export a complete JSON snapshot of all books, stock, customers, bills, and payroll
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('migration')}>
              <ArrowRightLeft size={14} /> Import / Migrate Data
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleDownloadBackup}>
              <Download size={14} /> Download JSON Backup
            </button>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ margin: 0 }}>Audit Log — Who Did What ({filteredLogs.length})</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="tabs">
              {(['all', 'today', 'week', 'month'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`tab-btn ${auditPreset === p ? 'active' : ''}`}
                  onClick={() => {
                    setAuditPreset(p);
                    setAuditPage(1);
                  }}
                >
                  {p === 'all' ? 'All' : p === 'today' ? 'Today' : p === 'week' ? '7 Days' : 'This Month'}
                </button>
              ))}
            </div>
            <div className="search-wrap" style={{ width: 220 }}>
              <Search size={14} />
              <input
                className="input"
                placeholder="Filter user, action, ref..."
                value={auditSearch}
                onChange={(e) => {
                  setAuditSearch(e.target.value);
                  setAuditPage(1);
                }}
              />
            </div>
          </div>
        </div>
        <div className="table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>User</th>
                <th>Action</th>
                <th>Reference</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {pageLogs.map((log) => (
                <tr key={log.id}>
                  <td className="mono" style={{ fontSize: 12 }}>{log.timestamp}</td>
                  <td style={{ fontWeight: 600 }}>{log.actorName}</td>
                  <td><span className="badge badge-neutral">{log.action}</span></td>
                  <td className="mono">{log.reference}</td>
                  <td style={{ fontSize: 12.5 }}>{log.details}</td>
                </tr>
              ))}
              {pageLogs.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                    No audit log entries match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', borderTop: '1px solid var(--border)', fontSize: 12.5 }}>
            <span>Page {safePage} of {totalPages}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-sm" disabled={safePage <= 1} onClick={() => setAuditPage((p) => p - 1)}>Prev</button>
              <button type="button" className="btn btn-sm" disabled={safePage >= totalPages} onClick={() => setAuditPage((p) => p + 1)}>Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
