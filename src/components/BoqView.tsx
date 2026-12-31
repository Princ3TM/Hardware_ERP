import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  FileOutput,
  Plus,
  Printer,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import type {
  BillOfQuantities,
  BoqItem,
  BoqSection,
  BoqStatus,
  Contractor,
  CurrencyCode,
  Product,
  ShopSettings,
  TradeDocument,
} from '../types';
import {
  calcBoqItemEffectiveQty,
  calcBoqItemTotal,
  calcBoqMarginPct,
  calcBoqTotals,
  formatMoney,
  generateDocNumber,
  getTotalStock,
} from '../utils/format';

interface BoqViewProps {
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  boqs: BillOfQuantities[];
  products: Product[];
  contractors: Contractor[];
  onSaveBoq: (
    boq: Omit<BillOfQuantities, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onDeleteBoq: (id: string) => Promise<boolean>;
  onConvertToQuote: (
    doc: Omit<TradeDocument, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onSendToPos: (boq: BillOfQuantities) => void;
  onNotify: (msg: string) => void;
}

const STANDARD_SECTIONS = [
  'Preliminaries & Site Setup',
  'Substructure & Foundation Concrete',
  'Superstructure & Brickwork',
  'Roofing Trusses & Sheeting',
  'Plumbing & Drainage',
  'Electrical & Lighting',
  'Plastering, Screed & Finishes',
  'Doors, Glazing & Hardware',
];

export const BoqView: React.FC<BoqViewProps> = ({
  settings,
  displayCurrency,
  boqs,
  products,
  contractors,
  onSaveBoq,
  onDeleteBoq,
  onConvertToQuote,
  onSendToPos,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [printBoq, setPrintBoq] = useState<BillOfQuantities | null>(null);
  const [saving, setSaving] = useState(false);

  const [boqNumber, setBoqNumber] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [clientName, setClientName] = useState('');
  const [contractorId, setContractorId] = useState('');
  const [siteLocation, setSiteLocation] = useState('');
  const [status, setStatus] = useState<BoqStatus>('Draft');
  const [contingencyPct, setContingencyPct] = useState(5);
  const [vatRate, setVatRate] = useState(settings.vatRate);
  const [sections, setSections] = useState<BoqSection[]>([]);

  const startNewBoq = () => {
    setEditingId(null);
    setBoqNumber(generateDocNumber('BOQ'));
    setProjectTitle('');
    setClientName('');
    setContractorId('');
    setSiteLocation('');
    setStatus('Draft');
    setContingencyPct(5);
    setVatRate(settings.vatRate);
    setSections([
      {
        id: `sec-${Date.now()}`,
        code: '01',
        title: 'Substructure & Foundation Concrete',
        items: [],
      },
    ]);
    setIsBuilderOpen(true);
  };

  const openEditBoq = (b: BillOfQuantities) => {
    setEditingId(b.id);
    setBoqNumber(b.boqNumber);
    setProjectTitle(b.projectTitle);
    setClientName(b.clientName);
    setContractorId(b.contractorId || '');
    setSiteLocation(b.siteLocation);
    setStatus(b.status);
    setContingencyPct(b.contingencyPct);
    setVatRate(b.vatRate);
    setSections(JSON.parse(JSON.stringify(b.sections)));
    setIsBuilderOpen(true);
  };

  const addSection = (title?: string) => {
    const nextCode = String(sections.length + 1).padStart(2, '0');
    setSections((prev) => [
      ...prev,
      {
        id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code: nextCode,
        title: title || STANDARD_SECTIONS[prev.length % STANDARD_SECTIONS.length],
        items: [],
      },
    ]);
  };

  const updateSectionTitle = (secId: string, title: string) => {
    setSections((prev) =>
      prev.map((s) => (s.id === secId ? { ...s, title } : s))
    );
  };

  const removeSection = (secId: string) => {
    setSections((prev) =>
      prev
        .filter((s) => s.id !== secId)
        .map((s, idx) => ({ ...s, code: String(idx + 1).padStart(2, '0') }))
    );
  };

  const addProductItem = (secId: string, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const item: BoqItem = {
      id: `bi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      productId: prod.id,
      sku: prod.sku,
      description: prod.name,
      unit: prod.unit,
      quantity: 10,
      wastagePct: prod.category === 'Timber & Roofing' ? 8 : 5,
      unitRate: prod.sellingPrice,
      costRate: prod.costPrice,
    };
    setSections((prev) =>
      prev.map((s) => (s.id === secId ? { ...s, items: [...s.items, item] } : s))
    );
  };

  const addCustomItem = (secId: string) => {
    const item: BoqItem = {
      id: `bi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      description: 'Site Labour / Custom Material',
      unit: 'each',
      quantity: 1,
      wastagePct: 0,
      unitRate: 0,
      costRate: 0,
    };
    setSections((prev) =>
      prev.map((s) => (s.id === secId ? { ...s, items: [...s.items, item] } : s))
    );
  };

  const updateItem = (secId: string, itemId: string, patch: Partial<BoqItem>) => {
    setSections((prev) =>
      prev.map((s) =>
        s.id === secId
          ? {
              ...s,
              items: s.items.map((it) =>
                it.id === itemId ? { ...it, ...patch } : it
              ),
            }
          : s
      )
    );
  };

  const removeItem = (secId: string, itemId: string) => {
    setSections((prev) =>
      prev.map((s) =>
        s.id === secId
          ? { ...s, items: s.items.filter((it) => it.id !== itemId) }
          : s
      )
    );
  };

  const totals = useMemo(
    () => calcBoqTotals(sections, contingencyPct, vatRate),
    [sections, contingencyPct, vatRate]
  );

  // Stock availability check across all inventory-linked BOQ items
  const stockCheck = useMemo(() => {
    const demand = new Map<string, { name: string; unit: string; required: number; onHand: number }>();
    for (const sec of sections) {
      for (const item of sec.items) {
        if (!item.productId) continue;
        const prod = products.find((p) => p.id === item.productId);
        if (!prod) continue;
        const eff = calcBoqItemEffectiveQty(item);
        const prev = demand.get(prod.id) || {
          name: prod.name,
          unit: prod.unit,
          required: 0,
          onHand: getTotalStock(prod),
        };
        prev.required = Number((prev.required + eff).toFixed(2));
        demand.set(prod.id, prev);
      }
    }
    const rows = Array.from(demand.values());
    const shortfalls = rows.filter((r) => r.required > r.onHand);
    return { rows, shortfalls };
  }, [sections, products]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectTitle.trim() || !clientName.trim()) {
      onNotify('Please enter both Project Title and Client / Contractor Name.');
      return;
    }
    setSaving(true);
    try {
      const ok = await onSaveBoq(
        {
          boqNumber: boqNumber || generateDocNumber('BOQ'),
          projectTitle: projectTitle.trim(),
          clientName: clientName.trim(),
          contractorId: contractorId || undefined,
          siteLocation: siteLocation.trim() || 'Harare Site',
          status,
          contingencyPct: Number(contingencyPct) || 0,
          vatRate: Number(vatRate) || 0,
          sections,
          subtotal: totals.subtotal,
          contingencyAmount: totals.contingencyAmount,
          vatAmount: totals.vatAmount,
          grandTotal: totals.grandTotal,
          createdAt: new Date().toISOString().slice(0, 10),
          updatedAt: new Date().toISOString().slice(0, 10),
        },
        editingId || undefined
      );
      if (ok) {
        onNotify(`Saved ${boqNumber} (${projectTitle}).`);
        setIsBuilderOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConvertBoqToQuote = async (b: BillOfQuantities) => {
    const items = b.sections.flatMap((sec) =>
      sec.items.map((it) => {
        const effQty = calcBoqItemEffectiveQty(it);
        return {
          productId: it.productId,
          sku: it.sku,
          name: `[${sec.code}] ${it.description}`,
          unit: it.unit,
          qty: effQty,
          unitPrice: it.unitRate,
          lineTotal: calcBoqItemTotal(it),
        };
      })
    );
    const today = new Date().toISOString().slice(0, 10);
    const validUntil = new Date(Date.now() + 14 * 86400000)
      .toISOString()
      .slice(0, 10);
    const ok = await onConvertToQuote({
      docNumber: generateDocNumber('QT'),
      docType: 'quotation',
      date: today,
      validUntil,
      customerName: b.clientName,
      siteAddress: b.siteLocation,
      branch: settings.branches[0] || 'Main Yard',
      status: 'Draft',
      items,
      subtotal: b.subtotal + b.contingencyAmount,
      vatAmount: b.vatAmount,
      total: b.grandTotal,
    });
    if (ok) {
      onNotify(`Converted ${b.boqNumber} into a formal Quotation.`);
    }
  };

  if (isBuilderOpen) {
    return (
      <div>
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                {editingId ? `Edit Bill of Quantities — ${boqNumber}` : `New Bill of Quantities — ${boqNumber}`}
              </h2>
              <p className="panel-subtitle">
                Build work sections, link shop materials, include wastage & contingency, and verify yard stock
              </p>
            </div>
            <div className="toolbar">
              <button
                type="button"
                className="btn"
                onClick={() => setIsBuilderOpen(false)}
              >
                Back to BOQ List
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={handleSave}
              >
                {saving ? 'Saving...' : 'Save BOQ'}
              </button>
            </div>
          </div>

          <form className="panel-body" onSubmit={handleSave}>
            <div className="form-grid" style={{ marginBottom: 18 }}>
              <div className="field">
                <label>BOQ Reference #</label>
                <input
                  className="input mono"
                  value={boqNumber}
                  onChange={(e) => setBoqNumber(e.target.value)}
                  required
                />
              </div>
              <div className="field" style={{ gridColumn: 'span 2' }}>
                <label>Project Title</label>
                <input
                  className="input"
                  placeholder="e.g., 4-Bedroom Double Storey — Substructure & Roof"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Link Contractor (Optional)</label>
                <select
                  className="select"
                  value={contractorId}
                  onChange={(e) => {
                    setContractorId(e.target.value);
                    const c = contractors.find((x) => x.id === e.target.value);
                    if (c) {
                      setClientName(c.companyName);
                      if (!siteLocation) setSiteLocation(c.activeSite);
                    }
                  }}
                >
                  <option value="">-- Walk-in / Custom Client --</option>
                  {contractors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Client / Contractor Name</label>
                <input
                  className="input"
                  placeholder="Client or Builder Name"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Site Location</label>
                <input
                  className="input"
                  placeholder="Stand #, Suburb"
                  value={siteLocation}
                  onChange={(e) => setSiteLocation(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Status</label>
                <select
                  className="select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as BoqStatus)}
                >
                  <option value="Draft">Draft</option>
                  <option value="Issued">Issued</option>
                  <option value="Approved">Approved</option>
                  <option value="Converted">Converted</option>
                </select>
              </div>
              <div className="field">
                <label>Contingency (%)</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step="0.5"
                  className="input mono"
                  value={contingencyPct}
                  onChange={(e) => setContingencyPct(Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>VAT Rate (%)</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step="0.5"
                  className="input mono"
                  value={vatRate}
                  onChange={(e) => setVatRate(Number(e.target.value))}
                />
              </div>
            </div>

            {/* Work Sections */}
            <div style={{ marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 14.5 }}>Work Sections & Material Schedule</h3>
              <button
                type="button"
                className="btn btn-sm btn-dark"
                onClick={() => addSection()}
              >
                <Plus size={14} /> Add Work Section
              </button>
            </div>

            {sections.map((sec) => {
              const secTotal = sec.items.reduce(
                (sum, it) => sum + calcBoqItemTotal(it),
                0
              );
              return (
                <div key={sec.id} className="boq-section-card">
                  <div className="boq-section-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
                      <span className="badge badge-neutral mono">SEC {sec.code}</span>
                      <input
                        className="input"
                        style={{ maxWidth: 420, fontWeight: 600 }}
                        value={sec.title}
                        onChange={(e) => updateSectionTitle(sec.id, e.target.value)}
                      />
                    </div>
                    <div className="toolbar">
                      <span className="mono" style={{ fontWeight: 700, fontSize: 13.5 }}>
                        {money(secTotal)}
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger-ghost"
                        onClick={() => removeSection(sec.id)}
                        title="Remove Section"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="table-wrap">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th style={{ minWidth: 220 }}>Item Description</th>
                          <th style={{ width: 90 }}>Unit</th>
                          <th style={{ width: 90 }} className="num">Net Qty</th>
                          <th style={{ width: 90 }} className="num">Waste %</th>
                          <th style={{ width: 95 }} className="num">Eff. Qty</th>
                          <th style={{ width: 115 }} className="num">Rate (USD)</th>
                          <th style={{ width: 120 }} className="num">Amount</th>
                          <th style={{ width: 46 }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {sec.items.length === 0 ? (
                          <tr>
                            <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 18 }}>
                              Add construction items from your catalog or insert a custom line below.
                            </td>
                          </tr>
                        ) : (
                          sec.items.map((it) => {
                            const eff = calcBoqItemEffectiveQty(it);
                            const amt = calcBoqItemTotal(it);
                            return (
                              <tr key={it.id}>
                                <td>
                                  <input
                                    className="input"
                                    value={it.description}
                                    onChange={(e) =>
                                      updateItem(sec.id, it.id, {
                                        description: e.target.value,
                                      })
                                    }
                                  />
                                </td>
                                <td>
                                  <input
                                    className="input mono"
                                    value={it.unit}
                                    onChange={(e) =>
                                      updateItem(sec.id, it.id, {
                                        unit: e.target.value,
                                      })
                                    }
                                  />
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.5"
                                    className="input mono num"
                                    value={it.quantity}
                                    onChange={(e) =>
                                      updateItem(sec.id, it.id, {
                                        quantity: Number(e.target.value),
                                      })
                                    }
                                  />
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    min={0}
                                    max={50}
                                    className="input mono num"
                                    value={it.wastagePct}
                                    onChange={(e) =>
                                      updateItem(sec.id, it.id, {
                                        wastagePct: Number(e.target.value),
                                      })
                                    }
                                  />
                                </td>
                                <td className="num" style={{ fontWeight: 600 }}>
                                  {eff}
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.05"
                                    className="input mono num"
                                    value={it.unitRate}
                                    onChange={(e) =>
                                      updateItem(sec.id, it.id, {
                                        unitRate: Number(e.target.value),
                                      })
                                    }
                                  />
                                </td>
                                <td className="num" style={{ fontWeight: 700 }}>
                                  {money(amt)}
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-danger-ghost"
                                    onClick={() => removeItem(sec.id, it.id)}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div
                    style={{
                      padding: '10px 14px',
                      background: 'var(--bg-surface-alt)',
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      gap: 10,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                    }}
                  >
                    <select
                      className="select"
                      style={{ maxWidth: 360 }}
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          addProductItem(sec.id, e.target.value);
                          e.target.value = '';
                        }
                      }}
                    >
                      <option value="">+ Add Material from Shop Inventory...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name} ({money(p.sellingPrice)}/{p.unit} · {getTotalStock(p)} avail)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => addCustomItem(sec.id)}
                    >
                      <Plus size={13} /> Add Custom / Labour Line
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Bottom Summary + Live Stock Availability Check */}
            <div className="grid-2" style={{ marginTop: 18 }}>
              <div className="panel" style={{ marginBottom: 0 }}>
                <div className="panel-header">
                  <h3 className="panel-title">Live Yard Stock Check</h3>
                  {stockCheck.shortfalls.length === 0 ? (
                    <span className="badge badge-success">
                      <CheckCircle2 size={13} /> All Materials In Stock
                    </span>
                  ) : (
                    <span className="badge badge-warning">
                      <AlertCircle size={13} /> {stockCheck.shortfalls.length} Shortfall(s)
                    </span>
                  )}
                </div>
                <div className="panel-body">
                  {stockCheck.rows.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                      Link inventory materials in the sections above to verify real-time stock across branches.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {stockCheck.rows.map((r) => {
                        const ok = r.onHand >= r.required;
                        return (
                          <div
                            key={r.name}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              fontSize: 12.5,
                              gap: 8,
                            }}
                          >
                            <span>{r.name}</span>
                            <span
                              className={`badge ${ok ? 'badge-success' : 'badge-danger'} mono`}
                            >
                              Need {r.required} / Have {r.onHand} {r.unit}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="panel" style={{ marginBottom: 0 }}>
                <div className="panel-header">
                  <h3 className="panel-title">BOQ Financial Summary</h3>
                </div>
                <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
                    <span>Measured Works Subtotal</span>
                    <strong className="mono">{money(totals.subtotal)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
                    <span>Contingency ({contingencyPct}%)</span>
                    <strong className="mono">{money(totals.contingencyAmount)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
                    <span>VAT ({vatRate}%)</span>
                    <strong className="mono">{money(totals.vatAmount)}</strong>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 17,
                      fontWeight: 800,
                      paddingTop: 10,
                      borderTop: '2px solid var(--border-strong)',
                    }}
                  >
                    <span>Grand Total Estimate</span>
                    <span className="mono" style={{ color: 'var(--accent)' }}>
                      {money(totals.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ClipboardList size={17} color="#d45d1e" />
              Bills of Quantities (BOQ)
            </h2>
            <p className="panel-subtitle">
              Create structured construction estimates with work sections, wastage factors, stock verification, and 1-click POS / Quotation conversion
            </p>
          </div>
          <button className="btn btn-primary" onClick={startNewBoq}>
            <Plus size={15} /> Create New BOQ
          </button>
        </div>

        <div className="table-wrap">
          {boqs.length === 0 ? (
            <div className="empty-state">
              <h3>No Bills of Quantities yet</h3>
              <p>Create your first construction project BOQ to estimate materials, wastage, and profit margins.</p>
              <button className="btn btn-primary" onClick={startNewBoq}>
                <Plus size={15} /> Create BOQ
              </button>
            </div>
          ) : (
            <table className="erp-table">
              <thead>
                <tr>
                  <th>BOQ #</th>
                  <th>Project & Site</th>
                  <th>Client / Contractor</th>
                  <th className="num">Sections</th>
                  <th className="num">Est. Margin</th>
                  <th className="num">Grand Total</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {boqs.map((b) => (
                  <tr key={b.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {b.boqNumber}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{b.projectTitle}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {b.siteLocation} · Updated {b.updatedAt}
                      </div>
                    </td>
                    <td>{b.clientName}</td>
                    <td className="num">{b.sections.length}</td>
                    <td className="num">
                      <span className="badge badge-success mono">
                        {calcBoqMarginPct(b)}%
                      </span>
                    </td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {money(b.grandTotal)}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          b.status === 'Approved'
                            ? 'badge-success'
                            : b.status === 'Issued'
                              ? 'badge-info'
                              : b.status === 'Converted'
                                ? 'badge-neutral'
                                : 'badge-warning'
                        }`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-sm"
                          onClick={() => openEditBoq(b)}
                        >
                          Edit
                        </button>
                        <button
                          className="btn btn-sm"
                          onClick={() => setPrintBoq(b)}
                          title="Print / Export BOQ Schedule"
                        >
                          <Printer size={13} /> Print
                        </button>
                        <button
                          className="btn btn-sm"
                          onClick={() => handleConvertBoqToQuote(b)}
                          title="Convert to Quotation"
                        >
                          <FileOutput size={13} /> Quote
                        </button>
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => onSendToPos(b)}
                          title="Load BOQ Materials into POS Cart"
                        >
                          <ShoppingCart size={13} /> POS
                        </button>
                        <button
                          className="btn btn-sm btn-danger-ghost"
                          onClick={() => onDeleteBoq(b.id)}
                          title="Delete BOQ"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Print-Ready BOQ Schedule Modal */}
      {printBoq && (
        <div className="modal-backdrop" onClick={() => setPrintBoq(null)}>
          <div
            className="modal-card wide"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header no-print">
              <h3 style={{ margin: 0 }}>BOQ Print Schedule — {printBoq.boqNumber}</h3>
              <button className="btn btn-sm" onClick={() => setPrintBoq(null)}>
                Close
              </button>
            </div>
            <div className="modal-body">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderBottom: '2px solid #161d24',
                  paddingBottom: 14,
                  marginBottom: 18,
                  gap: 16,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: 19 }}>{settings.shopName}</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                    {settings.address} · {settings.phone}
                  </div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Tax / VAT Reg: {settings.taxNumber}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--accent)' }}>
                    Bill of Quantities
                  </div>
                  <div className="mono" style={{ fontSize: 18, fontWeight: 700 }}>
                    {printBoq.boqNumber}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Date: {printBoq.updatedAt}
                  </div>
                </div>
              </div>

              <div className="grid-2" style={{ marginBottom: 18, fontSize: 13 }}>
                <div>
                  <strong>Project:</strong> {printBoq.projectTitle}
                  <br />
                  <strong>Site Location:</strong> {printBoq.siteLocation}
                </div>
                <div>
                  <strong>Client / Contractor:</strong> {printBoq.clientName}
                  <br />
                  <strong>Status:</strong> {printBoq.status}
                </div>
              </div>

              {printBoq.sections.map((sec) => (
                <div key={sec.id} style={{ marginBottom: 16 }}>
                  <div
                    style={{
                      background: '#f2eee6',
                      padding: '7px 12px',
                      fontWeight: 700,
                      fontSize: 13,
                      border: '1px solid var(--border)',
                    }}
                  >
                    SECTION {sec.code}: {sec.title.toUpperCase()}
                  </div>
                  <table className="erp-table" style={{ border: '1px solid var(--border)', borderTop: 'none' }}>
                    <thead>
                      <tr>
                        <th>Description</th>
                        <th>Unit</th>
                        <th className="num">Net Qty</th>
                        <th className="num">Waste %</th>
                        <th className="num">Eff. Qty</th>
                        <th className="num">Rate</th>
                        <th className="num">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sec.items.map((it) => (
                        <tr key={it.id}>
                          <td>{it.description}</td>
                          <td className="mono">{it.unit}</td>
                          <td className="num">{it.quantity}</td>
                          <td className="num">{it.wastagePct}%</td>
                          <td className="num">{calcBoqItemEffectiveQty(it)}</td>
                          <td className="num">{money(it.unitRate)}</td>
                          <td className="num" style={{ fontWeight: 600 }}>
                            {money(calcBoqItemTotal(it))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}

              <div
                style={{
                  marginLeft: 'auto',
                  maxWidth: 340,
                  borderTop: '2px solid #161d24',
                  paddingTop: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 13.5,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Measured Works Subtotal</span>
                  <span className="mono">{money(printBoq.subtotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Contingency ({printBoq.contingencyPct}%)</span>
                  <span className="mono">{money(printBoq.contingencyAmount)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>VAT ({printBoq.vatRate}%)</span>
                  <span className="mono">{money(printBoq.vatAmount)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 800, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                  <span>GRAND TOTAL</span>
                  <span className="mono">{money(printBoq.grandTotal)}</span>
                </div>
              </div>
            </div>
            <div className="modal-footer no-print">
              <button className="btn" onClick={() => setPrintBoq(null)}>
                Close
              </button>
              <button className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={14} /> Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
