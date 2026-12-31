import React, { useState } from 'react';
import {
  Camera,
  FileCheck2,
  FileText,
  Plus,
  Printer,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import type {
  CurrencyCode,
  NavTab,
  Product,
  ShopSettings,
  TradeDocItem,
  TradeDocType,
  TradeDocument,
} from '../types';
import {
  buildDocWhatsAppUrl,
  formatMoney,
  generateDocNumber,
} from '../utils/format';

interface DocumentsViewProps {
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  documents: TradeDocument[];
  products: Product[];
  onSaveDocument: (
    doc: Omit<TradeDocument, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onUpdateStatus: (id: string, status: string) => Promise<boolean>;
  onLoadQuoteToPos: (doc: TradeDocument) => void;
  onConvertQuoteToInvoice?: (doc: TradeDocument) => Promise<string | null>;
  onNavigate?: (tab: NavTab) => void;
  onNotify: (msg: string) => void;
}

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  settings,
  displayCurrency,
  documents,
  products,
  onSaveDocument,
  onUpdateStatus,
  onLoadQuoteToPos,
  onConvertQuoteToInvoice,
  onNavigate,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [tab, setTab] = useState<TradeDocType>('quotation');
  const [printDoc, setPrintDoc] = useState<TradeDocument | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [siteAddress, setSiteAddress] = useState('');
  const [branch, setBranch] = useState(settings.branches[0] || 'Main Yard');
  const [driverVehicle, setDriverVehicle] = useState('');
  const [items, setItems] = useState<TradeDocItem[]>([]);

  const filtered = documents.filter((d) => d.docType === tab);

  const addLine = (productId: string) => {
    const p = products.find((x) => x.id === productId);
    if (!p) return;
    setItems((prev) => [
      ...prev,
      {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        qty: 10,
        unitPrice: p.sellingPrice,
        lineTotal: Number((10 * p.sellingPrice).toFixed(2)),
      },
    ]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      onNotify('Add at least one item.');
      return;
    }
    const subtotal = Number(
      items.reduce((s, x) => s + x.lineTotal, 0).toFixed(2)
    );
    const vatAmount = Number(((subtotal * settings.vatRate) / 100).toFixed(2));
    const total = Number((subtotal + vatAmount).toFixed(2));
    const docNumber = generateDocNumber(tab === 'quotation' ? 'QT' : 'DN');
    const today = new Date().toISOString().slice(0, 10);

    const ok = await onSaveDocument({
      docNumber,
      docType: tab,
      date: today,
      validUntil:
        tab === 'quotation'
          ? new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
          : undefined,
      customerName: customerName.trim(),
      siteAddress: siteAddress.trim() || 'Harare Site',
      branch,
      driverVehicle: tab === 'delivery_note' ? driverVehicle.trim() : undefined,
      status: tab === 'quotation' ? 'Sent' : 'Pending Dispatch',
      items,
      subtotal,
      vatAmount,
      total,
    });
    if (ok) {
      setModalOpen(false);
      setCustomerName('');
      setSiteAddress('');
      setDriverVehicle('');
      setItems([]);
      onNotify(
        `${tab === 'quotation' ? 'Quotation' : 'Delivery Note'} ${docNumber} created.`
      );
    }
  };

  return (
    <div>
      <div className="panel">
        <div className="panel-header">
          <div className="tabs">
            <button
              className={`tab-btn ${tab === 'quotation' ? 'active' : ''}`}
              onClick={() => setTab('quotation')}
            >
              Quotations ({documents.filter((d) => d.docType === 'quotation').length})
            </button>
            <button
              className={`tab-btn ${tab === 'delivery_note' ? 'active' : ''}`}
              onClick={() => setTab('delivery_note')}
            >
              Delivery Notes ({documents.filter((d) => d.docType === 'delivery_note').length})
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {tab === 'quotation' && onNavigate && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('rfq_matcher')}
              >
                <Camera size={15} /> Upload BOQ / Quote Photo
              </button>
            )}
            <button
              className="btn btn-primary"
              onClick={() => {
                setItems([]);
                setModalOpen(true);
              }}
            >
              <Plus size={15} /> New {tab === 'quotation' ? 'Quotation' : 'Delivery Note'}
            </button>
          </div>
        </div>

        <div className="table-wrap">
          {filtered.length === 0 ? (
            <div className="empty-state">
              <h3>No {tab === 'quotation' ? 'Quotations' : 'Delivery Notes'} yet</h3>
              <p>Create one directly or upload a BOQ / photo of a quotation request.</p>
            </div>
          ) : (
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Doc #</th>
                  <th>Date</th>
                  <th>Customer & Site</th>
                  <th>{tab === 'quotation' ? 'Valid Until' : 'Driver / Truck'}</th>
                  <th className="num">Total</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((d) => (
                  <tr key={d.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {d.docNumber}
                    </td>
                    <td className="mono">{d.date}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{d.customerName}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {d.siteAddress} · {d.branch}
                      </div>
                    </td>
                    <td style={{ fontSize: 12.5 }}>
                      {tab === 'quotation'
                        ? d.validUntil || '14 days'
                        : d.driverVehicle || 'Unassigned'}
                    </td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {money(d.total)}
                    </td>
                    <td>
                      <select
                        className="select"
                        style={{ width: 145, padding: '4px 8px', fontSize: 12 }}
                        value={d.status}
                        onChange={(e) => onUpdateStatus(d.id, e.target.value)}
                      >
                        {tab === 'quotation' ? (
                          <>
                            <option value="Draft">Draft</option>
                            <option value="Sent">Sent</option>
                            <option value="Accepted">Accepted</option>
                            <option value="Expired">Expired</option>
                          </>
                        ) : (
                          <>
                            <option value="Pending Dispatch">Pending Dispatch</option>
                            <option value="In Transit">In Transit</option>
                            <option value="Delivered">Delivered</option>
                          </>
                        )}
                      </select>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-sm"
                          onClick={() => setPrintDoc(d)}
                        >
                          <Printer size={13} /> Print
                        </button>
                        {tab === 'quotation' && onConvertQuoteToInvoice && (
                          <button
                            className="btn btn-sm btn-primary"
                            onClick={async () => {
                              const invNo = await onConvertQuoteToInvoice(d);
                              if (invNo) {
                                onNotify(`Converted ${d.docNumber} → Invoice ${invNo}.`);
                                onNavigate?.('invoices');
                              }
                            }}
                          >
                            <FileCheck2 size={13} /> Convert to Invoice
                          </button>
                        )}
                        {tab === 'quotation' && (
                          <button
                            className="btn btn-sm btn-secondary"
                            onClick={() => onLoadQuoteToPos(d)}
                          >
                            <ShoppingCart size={13} /> To Till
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
      </div>

      {/* Create Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                {tab === 'quotation' ? <FileText size={16} /> : <Truck size={16} />}
                New {tab === 'quotation' ? 'Quotation' : 'Delivery Note'}
              </h3>
              <button className="btn btn-sm" onClick={() => setModalOpen(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="modal-body">
                <div className="form-grid" style={{ marginBottom: 14 }}>
                  <div className="field">
                    <label>Customer / Contractor</label>
                    <input
                      className="input"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Delivery Site Address</label>
                    <input
                      className="input"
                      value={siteAddress}
                      onChange={(e) => setSiteAddress(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Branch</label>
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
                  {tab === 'delivery_note' && (
                    <div className="field">
                      <label>Driver & Vehicle Reg</label>
                      <input
                        className="input"
                        placeholder="e.g. T. Ncube · 7T Tipper AFK 4821"
                        value={driverVehicle}
                        onChange={(e) => setDriverVehicle(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                <div className="field" style={{ marginBottom: 14 }}>
                  <label>Add Construction Material</label>
                  <select
                    className="select"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        addLine(e.target.value);
                        e.target.value = '';
                      }
                    }}
                  >
                    <option value="">+ Select material from inventory...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name} ({money(p.sellingPrice)}/{p.unit})
                      </option>
                    ))}
                  </select>
                </div>

                {items.length > 0 && (
                  <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
                    <thead>
                      <tr>
                        <th>Material</th>
                        <th className="num">Qty</th>
                        <th className="num">Rate</th>
                        <th className="num">Line Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((it, idx) => (
                        <tr key={idx}>
                          <td>{it.name}</td>
                          <td className="num" style={{ width: 100 }}>
                            <input
                              type="number"
                              min={1}
                              className="input mono num"
                              value={it.qty}
                              onChange={(e) => {
                                const qty = Number(e.target.value);
                                setItems((prev) =>
                                  prev.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          qty,
                                          lineTotal: Number(
                                            (qty * x.unitPrice).toFixed(2)
                                          ),
                                        }
                                      : x
                                  )
                                );
                              }}
                            />
                          </td>
                          <td className="num">{money(it.unitPrice)}</td>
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
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Document
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print Preview Modal */}
      {printDoc && (
        <div className="modal-backdrop" onClick={() => setPrintDoc(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header no-print">
              <h3 style={{ margin: 0 }}>{printDoc.docNumber}</h3>
              <button className="btn btn-sm" onClick={() => setPrintDoc(null)}>
                Close
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #161d24', paddingBottom: 12, marginBottom: 14 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17 }}>{settings.shopName}</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {settings.address} · {settings.phone}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--accent)' }}>
                    {printDoc.docType === 'quotation' ? 'Quotation' : 'Delivery Note'}
                  </div>
                  <div className="mono" style={{ fontSize: 16, fontWeight: 700 }}>
                    {printDoc.docNumber}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{printDoc.date}</div>
                </div>
              </div>

              <div style={{ fontSize: 13, marginBottom: 14 }}>
                <strong>Customer:</strong> {printDoc.customerName}
                <br />
                <strong>Site Address:</strong> {printDoc.siteAddress}
                {printDoc.driverVehicle && (
                  <>
                    <br />
                    <strong>Dispatch Vehicle:</strong> {printDoc.driverVehicle}
                  </>
                )}
              </div>

              <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
                <thead>
                  <tr>
                    <th>Description</th>
                    <th className="num">Qty</th>
                    {printDoc.docType === 'quotation' && <th className="num">Rate</th>}
                    {printDoc.docType === 'quotation' && <th className="num">Total</th>}
                  </tr>
                </thead>
                <tbody>
                  {printDoc.items.map((it, idx) => (
                    <tr key={idx}>
                      <td>{it.name}</td>
                      <td className="num">
                        {it.qty} {it.unit}
                      </td>
                      {printDoc.docType === 'quotation' && (
                        <td className="num">{money(it.unitPrice)}</td>
                      )}
                      {printDoc.docType === 'quotation' && (
                        <td className="num">{money(it.lineTotal)}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>

              {printDoc.docType === 'quotation' ? (
                <div style={{ marginLeft: 'auto', maxWidth: 260, marginTop: 14, display: 'flex', flexDirection: 'column', gap: 5, fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Subtotal</span>
                    <span className="mono">{money(printDoc.subtotal)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>VAT ({settings.vatRate}%)</span>
                    <span className="mono">{money(printDoc.vatAmount)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                    <span>TOTAL</span>
                    <span className="mono">{money(printDoc.total)}</span>
                  </div>
                </div>
              ) : (
                <div style={{ marginTop: 28, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, fontSize: 12.5 }}>
                  <div style={{ borderTop: '1px solid var(--border-strong)', paddingTop: 6 }}>
                    Dispatched By (Yard Supervisor)
                  </div>
                  <div style={{ borderTop: '1px solid var(--border-strong)', paddingTop: 6 }}>
                    Received in Good Order (Site Sign-off)
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer no-print">
              <button className="btn" onClick={() => setPrintDoc(null)}>
                Close
              </button>
              <a
                className="btn btn-success"
                href={buildDocWhatsAppUrl(printDoc, settings, displayCurrency)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Send by WhatsApp
              </a>
              <button className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={14} /> Print Document
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
