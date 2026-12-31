import React, { useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  PackageCheck,
  Plus,
  Printer,
  Truck,
} from 'lucide-react';
import type {
  ConstructionCategory,
  CurrencyCode,
  NavTab,
  PaymentRecord,
  Product,
  PurchaseOrder,
  PurchaseOrderItem,
  ShopSettings,
  Supplier,
  VendorBill,
} from '../types';
import { formatMoney, generateDocNumber } from '../utils/format';

interface ProcurementViewProps {
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  products: Product[];
  bills?: VendorBill[];
  payments?: PaymentRecord[];
  onSaveSupplier: (
    sup: Omit<Supplier, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onSavePo: (
    po: Omit<PurchaseOrder, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onReceivePo: (po: PurchaseOrder) => Promise<boolean>;
  onConvertPoToBill?: (po: PurchaseOrder) => Promise<string | null>;
  onNavigate?: (tab: NavTab) => void;
  onNotify: (msg: string) => void;
}

export const ProcurementView: React.FC<ProcurementViewProps> = ({
  settings,
  displayCurrency,
  suppliers,
  purchaseOrders,
  products,
  bills = [],
  payments = [],
  onSaveSupplier,
  onSavePo,
  onReceivePo,
  onConvertPoToBill,
  onNavigate,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [tab, setTab] = useState<'pos' | 'suppliers'>('pos');
  const [statementVendor, setStatementVendor] = useState<Supplier | null>(null);
  const [poModal, setPoModal] = useState(false);
  const [supModal, setSupModal] = useState(false);

  // PO state
  const [supplierName, setSupplierName] = useState(suppliers[0]?.name || '');
  const [branch, setBranch] = useState(settings.branches[0] || 'Main Yard');
  const [expectedDate, setExpectedDate] = useState(
    new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  );
  const [poItems, setPoItems] = useState<PurchaseOrderItem[]>([]);

  // Supplier state
  const [sName, setSName] = useState('');
  const [sCat, setSCat] = useState<ConstructionCategory>('Cement & Aggregates');
  const [sContact, setSContact] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sLead, setSLead] = useState(3);

  const addPoLine = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setPoItems((prev) => [
      ...prev,
      {
        productId: prod.id,
        sku: prod.sku,
        name: prod.name,
        unit: prod.unit,
        qty: 50,
        unitCost: prod.costPrice,
        lineTotal: Number((50 * prod.costPrice).toFixed(2)),
      },
    ]);
  };

  const updatePoQty = (idx: number, qty: number) => {
    setPoItems((prev) =>
      prev.map((it, i) =>
        i === idx
          ? { ...it, qty, lineTotal: Number((qty * it.unitCost).toFixed(2)) }
          : it
      )
    );
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (poItems.length === 0) {
      onNotify('Add at least one construction material to the Purchase Order.');
      return;
    }
    const totalCost = Number(
      poItems.reduce((s, it) => s + it.lineTotal, 0).toFixed(2)
    );
    const poNumber = generateDocNumber('PO');
    const ok = await onSavePo({
      poNumber,
      supplierName: supplierName || suppliers[0]?.name || 'Wholesale Supplier',
      branch,
      orderDate: new Date().toISOString().slice(0, 10),
      expectedDate,
      status: 'Ordered',
      items: poItems,
      totalCost,
    });
    if (ok) {
      setPoModal(false);
      setPoItems([]);
      onNotify(`Purchase Order ${poNumber} created.`);
    }
  };

  const handleReceive = async (po: PurchaseOrder) => {
    const ok = await onReceivePo(po);
    if (ok) {
      onNotify(`Received ${po.poNumber} and updated ${po.branch} stock.`);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onSaveSupplier({
      name: sName.trim(),
      category: sCat,
      contactName: sContact.trim(),
      phone: sPhone.trim(),
      leadTimeDays: Number(sLead) || 2,
    });
    if (ok) {
      setSupModal(false);
      setSName('');
      setSContact('');
      setSPhone('');
      onNotify(`Supplier ${sName} added.`);
    }
  };

  return (
    <div>
      <div className="panel">
        <div className="panel-header">
          <div className="tabs">
            <button
              className={`tab-btn ${tab === 'pos' ? 'active' : ''}`}
              onClick={() => setTab('pos')}
            >
              Purchase Orders ({purchaseOrders.length})
            </button>
            <button
              className={`tab-btn ${tab === 'suppliers' ? 'active' : ''}`}
              onClick={() => setTab('suppliers')}
            >
              Suppliers ({suppliers.length})
            </button>
          </div>
          <div className="toolbar">
            {tab === 'pos' ? (
              <button
                className="btn btn-primary"
                onClick={() => {
                  setSupplierName(suppliers[0]?.name || '');
                  setPoItems([]);
                  setPoModal(true);
                }}
              >
                <Plus size={15} /> Create Purchase Order
              </button>
            ) : (
              <button
                className="btn btn-primary"
                onClick={() => setSupModal(true)}
              >
                <Plus size={15} /> Add Supplier
              </button>
            )}
          </div>
        </div>

        {tab === 'pos' ? (
          <div className="table-wrap">
            {purchaseOrders.length === 0 ? (
              <div className="empty-state">
                <h3>No Purchase Orders yet</h3>
                <p>Create a supplier PO to restock low-inventory cement, steel, timber, or hardware.</p>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>PO #</th>
                    <th>Supplier</th>
                    <th>Destination Branch</th>
                    <th>Expected Date</th>
                    <th>Items</th>
                    <th className="num">Total Cost</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {purchaseOrders.map((po) => (
                    <tr key={po.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {po.poNumber}
                      </td>
                      <td style={{ fontWeight: 500 }}>{po.supplierName}</td>
                      <td>{po.branch}</td>
                      <td className="mono">{po.expectedDate}</td>
                      <td style={{ fontSize: 12.5 }}>
                        {po.items
                          .map((i) => `${i.qty} ${i.unit} ${i.name}`)
                          .join(', ')}
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {money(po.totalCost)}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            po.status === 'Received'
                              ? 'badge-success'
                              : po.status === 'Ordered'
                                ? 'badge-info'
                                : 'badge-warning'
                          }`}
                        >
                          {po.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                          {po.status !== 'Received' ? (
                            <button
                              className="btn btn-sm btn-success"
                              onClick={() => handleReceive(po)}
                            >
                              <PackageCheck size={14} /> Receive Goods
                            </button>
                          ) : (
                            <span className="badge badge-success">
                              <CheckCircle2 size={12} /> Stocked
                            </span>
                          )}
                          {onConvertPoToBill && (
                            <button
                              className="btn btn-sm btn-primary"
                              onClick={async () => {
                                const billNo = await onConvertPoToBill(po);
                                if (billNo) {
                                  onNotify(`Created Vendor Bill ${billNo} from ${po.poNumber}.`);
                                  onNavigate?.('bills');
                                }
                              }}
                            >
                              <FileSpreadsheet size={13} /> Convert to Bill
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Supplier Name</th>
                  <th>Material Specialty</th>
                  <th>Contact Person</th>
                  <th>Phone</th>
                  <th className="num">Lead Time</th>
                  <th style={{ textAlign: 'right' }}>Statement</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 600 }}>{s.name}</td>
                    <td>{s.category}</td>
                    <td>{s.contactName}</td>
                    <td className="mono">{s.phone}</td>
                    <td className="num">{s.leadTimeDays} days</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        className="btn btn-sm btn-secondary"
                        onClick={() => setStatementVendor(s)}
                      >
                        <FileText size={13} /> Statement
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Vendor Statement Modal */}
      {statementVendor && (
        <div className="modal-backdrop" onClick={() => setStatementVendor(null)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>
                Vendor Statement — {statementVendor.name}
              </h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-sm btn-primary" onClick={() => window.print()}>
                  <Printer size={13} /> Print Statement
                </button>
                <button className="btn btn-sm" onClick={() => setStatementVendor(null)}>
                  Close
                </button>
              </div>
            </div>
            <div className="modal-body">
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
                Contact: {statementVendor.contactName} · {statementVendor.phone} · Specialty: {statementVendor.category}
              </div>
              {(() => {
                const vBills = bills.filter(
                  (b) => b.vendorName.toLowerCase() === statementVendor.name.toLowerCase()
                );
                const vPmts = payments.filter(
                  (p) =>
                    p.direction === 'made' &&
                    p.partyName.toLowerCase() === statementVendor.name.toLowerCase()
                );
                const totalBilled = vBills.reduce((s, b) => s + b.total, 0);
                const totalPaid = vPmts.reduce((s, p) => s + p.amount, 0);
                const openBal = vBills.reduce((s, b) => s + b.balanceDue, 0);
                return (
                  <>
                    <div className="kpi-grid" style={{ marginBottom: 14 }}>
                      <div className="kpi-card">
                        <div className="kpi-label">Total Billed</div>
                        <div className="kpi-value">{money(totalBilled)}</div>
                      </div>
                      <div className="kpi-card">
                        <div className="kpi-label">Payments Made</div>
                        <div className="kpi-value" style={{ color: 'var(--success)' }}>{money(totalPaid)}</div>
                      </div>
                      <div className="kpi-card">
                        <div className="kpi-label">Open Balance Payable</div>
                        <div className="kpi-value" style={{ color: openBal > 0 ? 'var(--danger)' : 'var(--text-primary)' }}>{money(openBal)}</div>
                      </div>
                    </div>
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Document #</th>
                          <th>Type</th>
                          <th className="num">Amount</th>
                          <th className="num">Open Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vBills.map((b) => (
                          <tr key={b.id}>
                            <td className="mono">{b.billDate}</td>
                            <td className="mono" style={{ fontWeight: 600 }}>{b.billNumber}</td>
                            <td>Vendor Bill ({b.status})</td>
                            <td className="num">{money(b.total)}</td>
                            <td className="num" style={{ fontWeight: 700 }}>{money(b.balanceDue)}</td>
                          </tr>
                        ))}
                        {vPmts.map((p) => (
                          <tr key={p.id}>
                            <td className="mono">{p.date}</td>
                            <td className="mono" style={{ fontWeight: 600 }}>{p.paymentNumber}</td>
                            <td>Payment Made ({p.method})</td>
                            <td className="num" style={{ color: 'var(--success)' }}>-{money(p.amount)}</td>
                            <td className="num">—</td>
                          </tr>
                        ))}
                        {vBills.length === 0 && vPmts.length === 0 && (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                              No bills or payments recorded for this vendor yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Create PO Modal */}
      {poModal && (
        <div className="modal-backdrop" onClick={() => setPoModal(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Truck size={17} color="#d45d1e" /> New Supplier Purchase Order
              </h3>
              <button className="btn btn-sm" onClick={() => setPoModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleCreatePo}>
              <div className="modal-body">
                <div className="form-grid" style={{ marginBottom: 16 }}>
                  <div className="field">
                    <label>Supplier</label>
                    <select
                      className="select"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                    >
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Receiving Branch</label>
                    <select
                      className="select"
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                    >
                      {settings.branches.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Expected Delivery Date</label>
                    <input
                      type="date"
                      className="input mono"
                      value={expectedDate}
                      onChange={(e) => setExpectedDate(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="field" style={{ marginBottom: 14 }}>
                  <label>Add Material to Order</label>
                  <select
                    className="select"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        addPoLine(e.target.value);
                        e.target.value = '';
                      }
                    }}
                  >
                    <option value="">+ Select construction SKU...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name} (Cost: {money(p.costPrice)}/{p.unit})
                      </option>
                    ))}
                  </select>
                </div>

                {poItems.length > 0 && (
                  <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
                    <thead>
                      <tr>
                        <th>Material</th>
                        <th className="num">Qty</th>
                        <th className="num">Unit Cost</th>
                        <th className="num">Line Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {poItems.map((it, idx) => (
                        <tr key={idx}>
                          <td>{it.name}</td>
                          <td className="num" style={{ width: 110 }}>
                            <input
                              type="number"
                              min={1}
                              className="input mono num"
                              value={it.qty}
                              onChange={(e) =>
                                updatePoQty(idx, Number(e.target.value))
                              }
                            />
                          </td>
                          <td className="num">{money(it.unitCost)}</td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {money(it.lineTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setPoModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Issue Purchase Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Supplier Modal */}
      {supModal && (
        <div className="modal-backdrop" onClick={() => setSupModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Add Construction Supplier</h3>
              <button className="btn btn-sm" onClick={() => setSupModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleCreateSupplier}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Supplier Company Name</label>
                    <input
                      className="input"
                      value={sName}
                      onChange={(e) => setSName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Specialty Category</label>
                    <select
                      className="select"
                      value={sCat}
                      onChange={(e) =>
                        setSCat(e.target.value as ConstructionCategory)
                      }
                    >
                      <option value="Cement & Aggregates">Cement & Aggregates</option>
                      <option value="Steel & Rebar">Steel & Rebar</option>
                      <option value="Timber & Roofing">Timber & Roofing</option>
                      <option value="Plumbing & Drainage">Plumbing & Drainage</option>
                      <option value="Electrical & Lighting">Electrical & Lighting</option>
                      <option value="Paint & Finishes">Paint & Finishes</option>
                      <option value="Hardware & Tools">Hardware & Tools</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Contact Person</label>
                    <input
                      className="input"
                      value={sContact}
                      onChange={(e) => setSContact(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Phone</label>
                    <input
                      className="input"
                      value={sPhone}
                      onChange={(e) => setSPhone(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Lead Time (Days)</label>
                    <input
                      type="number"
                      min={1}
                      className="input mono"
                      value={sLead}
                      onChange={(e) => setSLead(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setSupModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
