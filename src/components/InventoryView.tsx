import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Barcode,
  Boxes,
  Edit3,
  Package,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  ConstructionCategory,
  ConstructionUnit,
  CurrencyCode,
  Product,
  ShopSettings,
  StockTransfer,
} from '../types';
import { formatMoney, getTotalStock } from '../utils/format';

interface InventoryViewProps {
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  products: Product[];
  stockTransfers?: StockTransfer[];
  isCashier?: boolean;
  onSaveProduct: (
    product: Omit<Product, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onDeleteProduct: (id: string) => Promise<boolean>;
  onTransferStock?: (params: {
    product: Product;
    fromBranch: string;
    toBranch: string;
    qty: number;
    note?: string;
  }) => Promise<boolean>;
  onUnpackBulkStock?: (params: {
    product: Product;
    branch: string;
    packsToOpen: number;
    packSize: number;
    bulkUnit: string;
  }) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

const CATEGORIES: ConstructionCategory[] = [
  'Cement & Aggregates',
  'Steel & Rebar',
  'Timber & Roofing',
  'Plumbing & Drainage',
  'Electrical & Lighting',
  'Paint & Finishes',
  'Hardware & Tools',
];

const UNITS: ConstructionUnit[] = [
  'bag',
  'length',
  'sheet',
  'm³',
  'm²',
  'box',
  'kg',
  'litre',
  'roll',
  'each',
];

export const InventoryView: React.FC<InventoryViewProps> = ({
  settings,
  displayCurrency,
  products,
  stockTransfers = [],
  isCashier = false,
  onSaveProduct,
  onDeleteProduct,
  onTransferStock,
  onUnpackBulkStock,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [lowOnly, setLowOnly] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ConstructionCategory>('Cement & Aggregates');
  const [unit, setUnit] = useState<ConstructionUnit>('bag');
  const [costPrice, setCostPrice] = useState(0);
  const [sellingPrice, setSellingPrice] = useState(0);
  const [reorderLevel, setReorderLevel] = useState(20);
  const [supplierName, setSupplierName] = useState('');
  const [branchStock, setBranchStock] = useState<Record<string, number>>({});

  // Transfer modal
  const [transferProd, setTransferProd] = useState<Product | null>(null);
  const [fromBranch, setFromBranch] = useState(settings.branches[0] || 'Main Yard');
  const [toBranch, setToBranch] = useState(settings.branches[1] || settings.branches[0] || 'Msasa Depot');
  const [transferQty, setTransferQty] = useState(10);

  // Unpack Bulk Pack modal
  const [unpackProd, setUnpackProd] = useState<Product | null>(null);
  const [unpackBranch, setUnpackBranch] = useState(settings.branches[0] || 'Main Yard');
  const [unpackBulkUnit, setUnpackBulkUnit] = useState('box');
  const [unpackPackSize, setUnpackPackSize] = useState(50);
  const [unpackPacks, setUnpackPacks] = useState(1);

  // Barcode Labels modal
  const [showLabelsModal, setShowLabelsModal] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'All' && p.category !== catFilter) return false;
      if (lowOnly && getTotalStock(p) > p.reorderLevel) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q)
      );
    });
  }, [products, search, catFilter, lowOnly]);

  const openNew = () => {
    setEditingId(null);
    setSku('');
    setName('');
    setCategory('Cement & Aggregates');
    setUnit('bag');
    setCostPrice(0);
    setSellingPrice(0);
    setReorderLevel(25);
    setSupplierName('');
    const initStock: Record<string, number> = {};
    settings.branches.forEach((b) => (initStock[b] = 0));
    setBranchStock(initStock);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditingId(p.id);
    setSku(p.sku);
    setName(p.name);
    setCategory(p.category);
    setUnit(p.unit);
    setCostPrice(p.costPrice);
    setSellingPrice(p.sellingPrice);
    setReorderLevel(p.reorderLevel);
    setSupplierName(p.supplierName);
    const nextStock: Record<string, number> = {};
    settings.branches.forEach((b) => (nextStock[b] = p.branchStock[b] || 0));
    setBranchStock(nextStock);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onSaveProduct(
      {
        sku: sku.trim().toUpperCase(),
        name: name.trim(),
        category,
        unit,
        costPrice: Number(costPrice) || 0,
        sellingPrice: Number(sellingPrice) || 0,
        reorderLevel: Number(reorderLevel) || 0,
        supplierName: supplierName.trim() || 'Direct Supplier',
        branchStock,
      },
      editingId || undefined
    );
    if (ok) {
      setModalOpen(false);
      onNotify(editingId ? `Updated ${name}.` : `Added ${name} to inventory.`);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferProd) return;
    if (fromBranch === toBranch) {
      onNotify('Select two different branches for a stock transfer.');
      return;
    }
    const avail = transferProd.branchStock[fromBranch] || 0;
    const qty = Math.min(avail, Number(transferQty) || 0);
    if (qty <= 0) {
      onNotify(`Insufficient stock in ${fromBranch}.`);
      return;
    }
    let ok = false;
    if (onTransferStock) {
      ok = await onTransferStock({
        product: transferProd,
        fromBranch,
        toBranch,
        qty,
      });
    } else {
      const nextStock = {
        ...transferProd.branchStock,
        [fromBranch]: avail - qty,
        [toBranch]: (transferProd.branchStock[toBranch] || 0) + qty,
      };
      const { id, ownerId: _o, orgId: _g, ...rest } = transferProd;
      ok = await onSaveProduct({ ...rest, branchStock: nextStock }, id);
    }
    if (ok) {
      setTransferProd(null);
      onNotify(`Transferred ${qty} ${transferProd.unit} from ${fromBranch} to ${toBranch} (voucher logged).`);
    }
  };

  const handleUnpack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unpackProd || !onUnpackBulkStock) return;
    const ok = await onUnpackBulkStock({
      product: unpackProd,
      branch: unpackBranch,
      packsToOpen: Math.max(1, Number(unpackPacks) || 1),
      packSize: Math.max(2, Number(unpackPackSize) || 2),
      bulkUnit: unpackBulkUnit.trim() || 'box',
    });
    if (ok) {
      onNotify(
        `Unpacked ${unpackPacks} ${unpackBulkUnit} (+${unpackPacks * unpackPackSize} ${unpackProd.unit}) into ${unpackBranch}.`
      );
      setUnpackProd(null);
    }
  };

  return (
    <div>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Package size={17} color="#d45d1e" />
              Multi-Branch Construction Inventory
            </h2>
            <p className="panel-subtitle">
              Track bags, lengths, sheets, bulk pack conversions, barcode labels, and inter-branch stock transfers
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowLabelsModal(true)}
            >
              <Barcode size={15} /> Barcode Labels
            </button>
            {!isCashier && (
              <button className="btn btn-primary" onClick={openNew}>
                <Plus size={15} /> Add Construction SKU
              </button>
            )}
          </div>
        </div>

        <div className="panel-body" style={{ paddingBottom: 12 }}>
          <div className="toolbar">
            <div className="search-wrap">
              <Search size={15} />
              <input
                className="input"
                placeholder="Search SKU, material name, or supplier..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="select"
              style={{ width: 200 }}
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={lowOnly}
                onChange={(e) => setLowOnly(e.target.checked)}
              />
              Low Stock Only
            </label>
          </div>
        </div>

        <div className="table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>SKU / Material</th>
                <th>Category</th>
                <th>Unit</th>
                {!isCashier && <th className="num">Cost</th>}
                <th className="num">Selling</th>
                {!isCashier && <th className="num">Margin</th>}
                {settings.branches.map((b) => (
                  <th key={b} className="num">
                    {b}
                  </th>
                ))}
                <th className="num">Total</th>
                {!isCashier && <th style={{ textAlign: 'right' }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const total = getTotalStock(p);
                const margin =
                  p.sellingPrice > 0
                    ? ((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100
                    : 0;
                const isLow = total <= p.reorderLevel;
                return (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {p.sku} · {p.supplierName}
                      </div>
                    </td>
                    <td style={{ fontSize: 12.5 }}>{p.category}</td>
                    <td className="mono">{p.unit}</td>
                    {!isCashier && <td className="num">{money(p.costPrice)}</td>}
                    <td className="num" style={{ fontWeight: 600 }}>
                      {money(p.sellingPrice)}
                    </td>
                    {!isCashier && (
                      <td className="num">
                        <span className="badge badge-neutral mono">
                          {margin.toFixed(0)}%
                        </span>
                      </td>
                    )}
                    {settings.branches.map((b) => (
                      <td key={b} className="num">
                        {p.branchStock[b] || 0}
                      </td>
                    ))}
                    <td className="num">
                      <span
                        className={`badge ${
                          isLow ? 'badge-danger' : 'badge-success'
                        } mono`}
                      >
                        {total}
                      </span>
                    </td>
                    {!isCashier && (
                      <td>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 5 }}>
                          {settings.branches.length > 1 && (
                            <button
                              className="btn btn-sm"
                              title="Transfer Between Branches"
                              onClick={() => {
                                setTransferProd(p);
                                setFromBranch(settings.branches[0]);
                                setToBranch(settings.branches[1]);
                                setTransferQty(10);
                              }}
                            >
                              <ArrowLeftRight size={13} />
                            </button>
                          )}
                          {onUnpackBulkStock && (
                            <button
                              className="btn btn-sm"
                              title="Unpack Bulk Box/Bundle into Retail Units"
                              onClick={() => {
                                setUnpackProd(p);
                                setUnpackBranch(settings.branches[0] || 'Main Yard');
                                setUnpackBulkUnit(p.bulkUnit || 'box');
                                setUnpackPackSize(p.packSize || 50);
                                setUnpackPacks(1);
                              }}
                            >
                              <Boxes size={13} />
                            </button>
                          )}
                          <button
                            className="btn btn-sm"
                            onClick={() => openEdit(p)}
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            className="btn btn-sm btn-danger-ghost"
                            onClick={() => onDeleteProduct(p.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit SKU Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>
                {editingId ? 'Edit Construction SKU' : 'Add Construction SKU'}
              </h3>
              <button className="btn btn-sm" onClick={() => setModalOpen(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label>SKU Code</label>
                    <input
                      className="input mono"
                      placeholder="e.g. CEM-325-50"
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Material Name</label>
                    <input
                      className="input"
                      placeholder="e.g. Portland Cement 32.5N 50kg"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Category</label>
                    <select
                      className="select"
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as ConstructionCategory)
                      }
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Unit of Measure</label>
                    <select
                      className="select"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value as ConstructionUnit)}
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Primary Supplier</label>
                    <input
                      className="input"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Cost Price (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className="input mono"
                      value={costPrice}
                      onChange={(e) => setCostPrice(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Selling Price (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className="input mono"
                      value={sellingPrice}
                      onChange={(e) => setSellingPrice(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Reorder Alert Level</label>
                    <input
                      type="number"
                      min={0}
                      className="input mono"
                      value={reorderLevel}
                      onChange={(e) => setReorderLevel(Number(e.target.value))}
                      required
                    />
                  </div>
                </div>

                <div style={{ marginTop: 18 }}>
                  <h4 style={{ margin: '0 0 10px', fontSize: 13 }}>
                    Stock Quantities by Branch ({unit})
                  </h4>
                  <div className="form-grid">
                    {settings.branches.map((b) => (
                      <div key={b} className="field">
                        <label>{b}</label>
                        <input
                          type="number"
                          min={0}
                          className="input mono"
                          value={branchStock[b] ?? 0}
                          onChange={(e) =>
                            setBranchStock((prev) => ({
                              ...prev,
                              [b]: Number(e.target.value),
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingId ? 'Save Changes' : 'Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inter-Branch Transfer Modal */}
      {transferProd && (
        <div className="modal-backdrop" onClick={() => setTransferProd(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Inter-Branch Stock Transfer</h3>
              <button className="btn btn-sm" onClick={() => setTransferProd(null)}>
                Close
              </button>
            </div>
            <form onSubmit={handleTransfer}>
              <div className="modal-body">
                <p style={{ marginTop: 0, fontSize: 13.5 }}>
                  <strong>{transferProd.name}</strong> ({transferProd.sku})
                </p>
                <div className="form-grid">
                  <div className="field">
                    <label>From Branch</label>
                    <select
                      className="select"
                      value={fromBranch}
                      onChange={(e) => setFromBranch(e.target.value)}
                    >
                      {settings.branches.map((b) => (
                        <option key={b} value={b}>
                          {b} ({transferProd.branchStock[b] || 0} {transferProd.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>To Branch</label>
                    <select
                      className="select"
                      value={toBranch}
                      onChange={(e) => setToBranch(e.target.value)}
                    >
                      {settings.branches.map((b) => (
                        <option key={b} value={b}>
                          {b} ({transferProd.branchStock[b] || 0} {transferProd.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Quantity ({transferProd.unit})</label>
                    <input
                      type="number"
                      min={1}
                      className="input mono"
                      value={transferQty}
                      onChange={(e) => setTransferQty(Number(e.target.value))}
                      required
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setTransferProd(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Confirm Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Recent Stock Transfer Vouchers */}
      {!isCashier && stockTransfers.length > 0 && (
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-header">
            <h3 style={{ margin: 0 }}>
              Inter-Branch Stock Transfer Vouchers ({stockTransfers.length})
            </h3>
          </div>
          <div className="table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Voucher #</th>
                  <th>Date</th>
                  <th>Item</th>
                  <th>Route</th>
                  <th className="num">Qty</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {stockTransfers.slice(0, 15).map((t) => (
                  <tr key={t.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{t.transferNumber}</td>
                    <td className="mono">{t.date}</td>
                    <td>{t.sku} · {t.productName}</td>
                    <td>{t.fromBranch} → <strong>{t.toBranch}</strong></td>
                    <td className="num" style={{ fontWeight: 700 }}>{t.qty} {t.unit}</td>
                    <td>{t.transferredBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Unpack Bulk Pack Modal */}
      {unpackProd && (
        <div className="modal-backdrop" onClick={() => setUnpackProd(null)}>
          <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Unpack Bulk Pack — {unpackProd.sku}</h3>
              <button className="btn btn-sm" onClick={() => setUnpackProd(null)}>
                Close
              </button>
            </div>
            <form onSubmit={handleUnpack}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Break bulk boxes/bundles of <strong>{unpackProd.name}</strong> into sellable retail units (<code>{unpackProd.unit}</code>).
                </div>
                <div>
                  <label className="field-label">Branch</label>
                  <select className="input" value={unpackBranch} onChange={(e) => setUnpackBranch(e.target.value)}>
                    {settings.branches.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                  <div>
                    <label className="field-label">Bulk Unit</label>
                    <input className="input" value={unpackBulkUnit} onChange={(e) => setUnpackBulkUnit(e.target.value)} placeholder="box" />
                  </div>
                  <div>
                    <label className="field-label">Units / Pack</label>
                    <input type="number" min={2} className="input mono" value={unpackPackSize} onChange={(e) => setUnpackPackSize(Number(e.target.value))} />
                  </div>
                  <div>
                    <label className="field-label">Packs Opened</label>
                    <input type="number" min={1} className="input mono" value={unpackPacks} onChange={(e) => setUnpackPacks(Number(e.target.value))} />
                  </div>
                </div>
                <div className="badge badge-info" style={{ padding: '8px 12px' }}>
                  Will add <strong>+{(unpackPacks || 0) * (unpackPackSize || 0)} {unpackProd.unit}</strong> to {unpackBranch}.
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setUnpackProd(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Unpack to Retail Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Barcode Shelf Labels Modal */}
      {showLabelsModal && (
        <div className="modal-backdrop" onClick={() => setShowLabelsModal(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header no-print">
              <h3 style={{ margin: 0 }}>Printable Shelf Barcode Labels ({filtered.length} SKUs)</h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-sm btn-primary" onClick={() => window.print()}>
                  <Printer size={13} /> Print Labels
                </button>
                <button className="btn btn-sm" onClick={() => setShowLabelsModal(false)}>
                  Close
                </button>
              </div>
            </div>
            <div className="modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: 10 }}>
                {filtered.slice(0, 36).map((p) => {
                  const code = p.barcode || p.sku;
                  return (
                    <div
                      key={p.id}
                      style={{
                        border: '1px dashed var(--border-strong)',
                        borderRadius: 6,
                        padding: 10,
                        background: '#fff',
                        color: '#111',
                      }}
                    >
                      <div style={{ fontSize: 11.5, fontWeight: 700, lineHeight: 1.25, marginBottom: 4 }}>
                        {p.name}
                      </div>
                      <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>
                        {money(p.sellingPrice)} <span style={{ fontSize: 11, fontWeight: 500 }}>/ {p.unit}</span>
                      </div>
                      <svg width="100%" height="28" viewBox="0 0 140 28" aria-label={code}>
                        {code.split('').map((ch, idx) => {
                          const w = ((ch.charCodeAt(0) % 3) + 1) * 1.4;
                          const x = 4 + idx * (132 / Math.max(8, code.length));
                          return <rect key={idx} x={x} y={2} width={w} height={24} fill="#111" />;
                        })}
                      </svg>
                      <div className="mono" style={{ fontSize: 10.5, textAlign: 'center', letterSpacing: '0.08em' }}>
                        {code}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
