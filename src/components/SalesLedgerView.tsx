import React, { useState } from 'react';
import {
  CheckCircle2,
  DollarSign,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  BankAccount,
  Contractor,
  CreditNote,
  CurrencyCode,
  PaymentRecord,
  Product,
  RecurringTemplate,
  Sale,
  SaleItem,
  ShopSettings,
} from '../types';
import {
  buildSaleWhatsAppUrl,
  formatMoney,
  generateDocNumber,
} from '../utils/format';

export type SalesSubView =
  | 'invoices'
  | 'recurring_invoices'
  | 'payments_received'
  | 'credit_notes';

interface SalesLedgerViewProps {
  mode: SalesSubView;
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  sales: Sale[];
  products?: Product[];
  bankAccounts?: BankAccount[];
  contractors: Contractor[];
  payments: PaymentRecord[];
  creditNotes: CreditNote[];
  recurringTemplates: RecurringTemplate[];
  onRecordSale?: (
    sale: Omit<Sale, 'ownerId' | 'orgId' | 'id'>,
    stockAdjustmentsList: { productId: string; branch: string; newQty: number }[],
    contractorBalanceUpdate?: { contractorId: string; newBalance: number }
  ) => Promise<boolean>;
  onRecordInvoicePayment?: (params: {
    sale: Sale;
    amount: number;
    method: string;
    reference?: string;
    bankAccountId?: string;
  }) => Promise<boolean>;
  onRecordPayment: (
    pmt: Omit<PaymentRecord, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onSaveCreditNote: (
    note: Omit<CreditNote, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onApplyCreditNote: (note: CreditNote) => Promise<boolean>;
  onSaveRecurring: (
    tpl: Omit<RecurringTemplate, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onRunRecurring: (tpl: RecurringTemplate) => Promise<boolean>;
  onNewInvoice: () => void;
  onNotify: (msg: string) => void;
}

export const SalesLedgerView: React.FC<SalesLedgerViewProps> = ({
  mode,
  settings,
  displayCurrency,
  sales,
  products = [],
  bankAccounts = [],
  contractors,
  payments,
  creditNotes,
  recurringTemplates,
  onRecordSale,
  onRecordInvoicePayment,
  onRecordPayment,
  onSaveCreditNote,
  onApplyCreditNote,
  onSaveRecurring,
  onRunRecurring,
  onNewInvoice,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [printSale, setPrintSale] = useState<Sale | null>(null);

  // Direct Back-Office New Invoice Modal
  const [invModal, setInvModal] = useState(false);
  const [invCustomerId, setInvCustomerId] = useState(contractors[0]?.id || '');
  const [invCustomerName, setInvCustomerName] = useState('');
  const [invBranch, setInvBranch] = useState(settings.branches[0] || 'Main Yard');
  const [invMethod, setInvMethod] = useState<Sale['paymentMethod']>('Contractor Credit');
  const [invItems, setInvItems] = useState<SaleItem[]>([]);

  // Linked Record Payment for a specific Invoice
  const [payInvTarget, setPayInvTarget] = useState<Sale | null>(null);
  const [payInvAmount, setPayInvAmount] = useState(0);
  const [payInvMethod, setPayInvMethod] = useState('Bank Transfer');
  const [payInvBankId, setPayInvBankId] = useState(bankAccounts[0]?.id || '');
  const [payInvRef, setPayInvRef] = useState('');

  // Payment Received modal
  const [pmtModal, setPmtModal] = useState(false);
  const [pmtCustomerId, setPmtCustomerId] = useState(contractors[0]?.id || '');
  const [pmtAmount, setPmtAmount] = useState(0);
  const [pmtMethod, setPmtMethod] = useState('Bank Transfer');
  const [pmtRef, setPmtRef] = useState('');

  // Credit Note modal
  const [cnModal, setCnModal] = useState(false);
  const [cnCustomerId, setCnCustomerId] = useState(contractors[0]?.id || '');
  const [cnAmount, setCnAmount] = useState(0);
  const [cnReason, setCnReason] = useState('');

  // Recurring Invoice modal
  const [recModal, setRecModal] = useState(false);
  const [recName, setRecName] = useState('');
  const [recCustomerId, setRecCustomerId] = useState(contractors[0]?.id || '');
  const [recFreq, setRecFreq] = useState<'Weekly' | 'Monthly' | 'Quarterly'>(
    'Monthly'
  );
  const [recAmount, setRecAmount] = useState(0);
  const [recNextDate, setRecNextDate] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );

  const invoices = sales.filter(
    (s) => s.paymentMethod === 'Contractor Credit' || s.status === 'On Credit'
  );
  const receivedPayments = payments.filter((p) => p.direction === 'received');
  const customerCredits = creditNotes.filter(
    (c) => c.kind === 'customer_credit'
  );
  const recurringInvoices = recurringTemplates.filter(
    (r) => r.kind === 'invoice'
  );

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const ctr = contractors.find((c) => c.id === pmtCustomerId);
    if (!ctr || pmtAmount <= 0) return;
    const num = generateDocNumber('PRV');
    const ok = await onRecordPayment({
      paymentNumber: num,
      direction: 'received',
      date: new Date().toISOString().slice(0, 10),
      partyName: ctr.companyName,
      partyId: ctr.id,
      method: pmtMethod,
      reference: pmtRef.trim() || undefined,
      amount: Number(pmtAmount),
    });
    if (ok) {
      setPmtModal(false);
      setPmtAmount(0);
      setPmtRef('');
      onNotify(`Recorded payment ${num} from ${ctr.companyName}.`);
    }
  };

  const handleSaveCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ctr = contractors.find((c) => c.id === cnCustomerId);
    if (!ctr || cnAmount <= 0) return;
    const num = generateDocNumber('CN');
    const ok = await onSaveCreditNote({
      noteNumber: num,
      kind: 'customer_credit',
      date: new Date().toISOString().slice(0, 10),
      partyName: ctr.companyName,
      partyId: ctr.id,
      reason: cnReason.trim(),
      amount: Number(cnAmount),
      remainingAmount: Number(cnAmount),
      status: 'Open',
    });
    if (ok) {
      setCnModal(false);
      setCnAmount(0);
      setCnReason('');
      onNotify(`Issued Credit Note ${num}.`);
    }
  };

  const handleSaveRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    const ctr = contractors.find((c) => c.id === recCustomerId);
    const ok = await onSaveRecurring({
      profileName: recName.trim(),
      kind: 'invoice',
      partyName: ctr?.companyName || 'Account Customer',
      partyId: ctr?.id,
      category: 'Hardware & Tools',
      branch: settings.branches[0] || 'Main Yard',
      frequency: recFreq,
      nextRunDate: recNextDate,
      amount: Number(recAmount),
      status: 'Active',
    });
    if (ok) {
      setRecModal(false);
      setRecName('');
      setRecAmount(0);
      onNotify(`Saved recurring invoice profile "${recName}".`);
    }
  };

  return (
    <div>
      {/* 1. INVOICES */}
      {mode === 'invoices' && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Invoices ({invoices.length})</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              {onRecordSale && products.length > 0 && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setInvCustomerId(contractors[0]?.id || '');
                    setInvCustomerName(contractors[0]?.companyName || '');
                    setInvItems([]);
                    setInvModal(true);
                  }}
                >
                  <Plus size={14} /> New Invoice
                </button>
              )}
              <button className="btn btn-secondary btn-sm" onClick={onNewInvoice}>
                Open POS Till
              </button>
            </div>
          </div>
          <div className="table-wrap">
            {invoices.length === 0 ? (
              <div className="empty-state">
                <h3>No credit invoices yet</h3>
                <button
                  className="btn btn-primary"
                  onClick={() =>
                    onRecordSale && products.length > 0
                      ? setInvModal(true)
                      : onNewInvoice()
                  }
                >
                  <Plus size={14} /> Create Invoice
                </button>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Invoice #</th>
                    <th>Date</th>
                    <th>Customer</th>
                    <th>Branch</th>
                    <th className="num">Total</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((s) => (
                    <tr key={s.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {s.invoiceNumber}
                      </td>
                      <td className="mono">{s.date}</td>
                      <td style={{ fontWeight: 500 }}>{s.customerName}</td>
                      <td>{s.branch}</td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {money(s.total)}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            s.status === 'Paid'
                              ? 'badge-success'
                              : s.status === 'Void'
                                ? 'badge-danger'
                                : 'badge-warning'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                          {onRecordInvoicePayment &&
                            (s.status === 'On Credit' || s.status === 'Partial') && (
                              <button
                                className="btn btn-sm btn-primary"
                                onClick={() => {
                                  setPayInvTarget(s);
                                  setPayInvAmount(s.total);
                                  setPayInvBankId(bankAccounts[0]?.id || '');
                                  setPayInvRef('');
                                }}
                              >
                                <DollarSign size={13} /> Record Payment
                              </button>
                            )}
                          <button
                            className="btn btn-sm"
                            onClick={() => setPrintSale(s)}
                          >
                            <Printer size={13} /> Print / WhatsApp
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
      )}

      {/* 2. RECURRING INVOICES */}
      {mode === 'recurring_invoices' && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              Recurring Invoices ({recurringInvoices.length})
            </h2>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setRecCustomerId(contractors[0]?.id || '');
                setRecModal(true);
              }}
            >
              <Plus size={14} /> New Recurring Invoice
            </button>
          </div>
          <div className="table-wrap">
            {recurringInvoices.length === 0 ? (
              <div className="empty-state">
                <h3>No recurring invoice profiles</h3>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Profile Name</th>
                    <th>Customer</th>
                    <th>Frequency</th>
                    <th>Next Invoice Date</th>
                    <th className="num">Amount (Ex-VAT)</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recurringInvoices.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.profileName}</td>
                      <td>{r.partyName}</td>
                      <td>{r.frequency}</td>
                      <td className="mono">{r.nextRunDate}</td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {money(r.amount)}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            r.status === 'Active' ? 'badge-success' : 'badge-neutral'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={async () => {
                            const ok = await onRunRecurring(r);
                            if (ok)
                              onNotify(`Generated invoice for "${r.profileName}".`);
                          }}
                        >
                          <Play size={12} /> Generate Now
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 3. PAYMENTS RECEIVED */}
      {mode === 'payments_received' && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              Payments Received ({receivedPayments.length})
            </h2>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setPmtCustomerId(contractors[0]?.id || '');
                setPmtModal(true);
              }}
            >
              <Plus size={14} /> Record Payment
            </button>
          </div>
          <div className="table-wrap">
            {receivedPayments.length === 0 ? (
              <div className="empty-state">
                <h3>No customer payments recorded</h3>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Payment #</th>
                    <th>Date</th>
                    <th>Customer</th>
                    <th>Method</th>
                    <th>Reference</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {receivedPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {p.paymentNumber}
                      </td>
                      <td className="mono">{p.date}</td>
                      <td style={{ fontWeight: 500 }}>{p.partyName}</td>
                      <td>{p.method}</td>
                      <td className="mono">{p.reference || '—'}</td>
                      <td className="num" style={{ fontWeight: 700, color: 'var(--success)' }}>
                        {money(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 4. CREDIT NOTES */}
      {mode === 'credit_notes' && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              Credit Notes ({customerCredits.length})
            </h2>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setCnCustomerId(contractors[0]?.id || '');
                setCnModal(true);
              }}
            >
              <Plus size={14} /> New Credit Note
            </button>
          </div>
          <div className="table-wrap">
            {customerCredits.length === 0 ? (
              <div className="empty-state">
                <h3>No customer credit notes</h3>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Credit Note #</th>
                    <th>Date</th>
                    <th>Customer</th>
                    <th>Reason</th>
                    <th className="num">Amount</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {customerCredits.map((c) => (
                    <tr key={c.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {c.noteNumber}
                      </td>
                      <td className="mono">{c.date}</td>
                      <td style={{ fontWeight: 500 }}>{c.partyName}</td>
                      <td style={{ fontSize: 12.5 }}>{c.reason}</td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {money(c.amount)}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            c.status === 'Applied'
                              ? 'badge-success'
                              : 'badge-warning'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {c.status === 'Open' ? (
                          <button
                            className="btn btn-sm btn-dark"
                            onClick={async () => {
                              const ok = await onApplyCreditNote(c);
                              if (ok)
                                onNotify(
                                  `Applied ${c.noteNumber} to ${c.partyName}'s balance.`
                                );
                            }}
                          >
                            <CheckCircle2 size={13} /> Apply to Balance
                          </button>
                        ) : (
                          <span className="badge badge-neutral">Settled</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {pmtModal && (
        <div className="modal-backdrop" onClick={() => setPmtModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Record Payment Received</h3>
              <button className="btn btn-sm" onClick={() => setPmtModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleSavePayment}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Customer</label>
                    <select
                      className="select"
                      value={pmtCustomerId}
                      onChange={(e) => setPmtCustomerId(e.target.value)}
                      required
                    >
                      {contractors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName} (Balance: {money(c.currentBalance)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Amount Received (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      className="input mono"
                      value={pmtAmount}
                      onChange={(e) => setPmtAmount(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Payment Mode</label>
                    <select
                      className="select"
                      value={pmtMethod}
                      onChange={(e) => setPmtMethod(e.target.value)}
                    >
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cash (USD)">Cash (USD)</option>
                      <option value="EcoCash / Mobile">EcoCash / Mobile</option>
                    </select>
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Reference #</label>
                    <input
                      className="input mono"
                      value={pmtRef}
                      onChange={(e) => setPmtRef(e.target.value)}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setPmtModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Credit Note Modal */}
      {cnModal && (
        <div className="modal-backdrop" onClick={() => setCnModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>New Customer Credit Note</h3>
              <button className="btn btn-sm" onClick={() => setCnModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleSaveCredit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Customer</label>
                    <select
                      className="select"
                      value={cnCustomerId}
                      onChange={(e) => setCnCustomerId(e.target.value)}
                      required
                    >
                      {contractors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Credit Amount (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      className="input mono"
                      value={cnAmount}
                      onChange={(e) => setCnAmount(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Reason</label>
                    <input
                      className="input"
                      placeholder="e.g., Returned surplus roofing sheets"
                      value={cnReason}
                      onChange={(e) => setCnReason(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setCnModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Issue Credit Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Recurring Invoice Modal */}
      {recModal && (
        <div className="modal-backdrop" onClick={() => setRecModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <RefreshCw size={16} color="#d45d1e" /> New Recurring Invoice
              </h3>
              <button className="btn btn-sm" onClick={() => setRecModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleSaveRecurring}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Profile Name</label>
                    <input
                      className="input"
                      placeholder="e.g., Monthly Scaffolding Rental"
                      value={recName}
                      onChange={(e) => setRecName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Customer</label>
                    <select
                      className="select"
                      value={recCustomerId}
                      onChange={(e) => setRecCustomerId(e.target.value)}
                    >
                      {contractors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Frequency</label>
                    <select
                      className="select"
                      value={recFreq}
                      onChange={(e) =>
                        setRecFreq(
                          e.target.value as 'Weekly' | 'Monthly' | 'Quarterly'
                        )
                      }
                    >
                      <option value="Weekly">Weekly</option>
                      <option value="Monthly">Monthly</option>
                      <option value="Quarterly">Quarterly</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Amount Ex-VAT (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      className="input mono"
                      value={recAmount}
                      onChange={(e) => setRecAmount(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Next Invoice Date</label>
                    <input
                      type="date"
                      className="input mono"
                      value={recNextDate}
                      onChange={(e) => setRecNextDate(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setRecModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print / WhatsApp Invoice Modal */}
      {printSale && (
        <div className="modal-backdrop" onClick={() => setPrintSale(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header no-print">
              <h3 style={{ margin: 0 }}>Invoice {printSale.invoiceNumber}</h3>
              <button className="btn btn-sm" onClick={() => setPrintSale(null)}>
                Close
              </button>
            </div>
            <div className="modal-body">
              <h2 style={{ margin: 0 }}>{settings.shopName}</h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
                {settings.address} · {settings.taxNumber}
              </div>
              <div style={{ fontSize: 13, marginBottom: 12 }}>
                <strong>Bill To:</strong> {printSale.customerName} ·{' '}
                <strong>Date:</strong> {printSale.date}
              </div>
              <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Qty</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {printSale.items.map((it, idx) => (
                    <tr key={idx}>
                      <td>{it.name}</td>
                      <td className="num">{it.qty} {it.unit}</td>
                      <td className="num">{money(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ textAlign: 'right', marginTop: 12, fontWeight: 800, fontSize: 16 }} className="mono">
                Total: {money(printSale.total)}
              </div>
            </div>
            <div className="modal-footer no-print">
              <a
                className="btn btn-success"
                href={buildSaleWhatsAppUrl(printSale, settings, displayCurrency)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Send by WhatsApp
              </a>
              <button className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={14} /> Print
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Direct Back-Office New Invoice Modal */}
      {invModal && onRecordSale && (
        <div className="modal-backdrop" onClick={() => setInvModal(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Create Back-Office Invoice</h3>
              <button className="btn btn-sm" onClick={() => setInvModal(false)}>
                Close
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (invItems.length === 0) {
                  onNotify('Add at least one product line.');
                  return;
                }
                const ctr = contractors.find((c) => c.id === invCustomerId);
                const subtotal = Number(
                  invItems.reduce((s, it) => s + it.lineTotal, 0).toFixed(2)
                );
                const vatAmount = Number(
                  ((subtotal * settings.vatRate) / 100).toFixed(2)
                );
                const total = Number((subtotal + vatAmount).toFixed(2));
                const costTotal = Number(
                  invItems.reduce((s, it) => s + it.costPrice * it.qty, 0).toFixed(2)
                );
                const invNo = generateDocNumber('INV');
                const stockAdjustmentsList = invItems
                  .map((it) => {
                    const p = products.find((x) => x.id === it.productId);
                    if (!p) return null;
                    const cur = p.branchStock[invBranch] || 0;
                    return {
                      productId: p.id,
                      branch: invBranch,
                      newQty: Math.max(0, Number((cur - it.qty).toFixed(2))),
                    };
                  })
                  .filter(
                    (x): x is { productId: string; branch: string; newQty: number } =>
                      x !== null
                  );
                const contractorBalanceUpdate =
                  invMethod === 'Contractor Credit' && ctr
                    ? {
                        contractorId: ctr.id,
                        newBalance: Number((ctr.currentBalance + total).toFixed(2)),
                      }
                    : undefined;
                const ok = await onRecordSale(
                  {
                    invoiceNumber: invNo,
                    date: new Date().toISOString().slice(0, 10),
                    branch: invBranch,
                    customerName: ctr?.companyName || invCustomerName.trim() || 'Walk-in Customer',
                    customerPhone: ctr?.phone,
                    contractorId: ctr?.id,
                    servedBy: 'Backoffice',
                    paymentMethod: invMethod,
                    currency: 'USD',
                    items: invItems,
                    subtotal,
                    vatAmount,
                    total,
                    costTotal,
                    status: invMethod === 'Contractor Credit' ? 'On Credit' : 'Paid',
                  },
                  stockAdjustmentsList,
                  contractorBalanceUpdate
                );
                if (ok) {
                  setInvModal(false);
                  setInvItems([]);
                  onNotify(`Created Invoice ${invNo} (${money(total)}).`);
                }
              }}
            >
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="field-label">Customer / Contractor</label>
                    <select
                      className="input"
                      value={invCustomerId}
                      onChange={(e) => {
                        setInvCustomerId(e.target.value);
                        const c = contractors.find((x) => x.id === e.target.value);
                        setInvCustomerName(c?.companyName || '');
                      }}
                    >
                      <option value="">Walk-in / Custom Name</option>
                      {contractors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName} (Bal: {money(c.currentBalance)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Branch</label>
                    <select
                      className="input"
                      value={invBranch}
                      onChange={(e) => setInvBranch(e.target.value)}
                    >
                      {settings.branches.map((b) => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Payment Terms</label>
                    <select
                      className="input"
                      value={invMethod}
                      onChange={(e) => setInvMethod(e.target.value as Sale['paymentMethod'])}
                    >
                      <option value="Contractor Credit">Contractor Credit (On Account)</option>
                      <option value="Bank Transfer">Bank Transfer (Paid)</option>
                      <option value="Cash (USD)">Cash (USD)</option>
                      <option value="EcoCash / Mobile">EcoCash / Mobile</option>
                    </select>
                  </div>
                </div>
                {!invCustomerId && (
                  <div>
                    <label className="field-label">Customer Name</label>
                    <input
                      className="input"
                      required
                      placeholder="Enter customer name"
                      value={invCustomerName}
                      onChange={(e) => setInvCustomerName(e.target.value)}
                    />
                  </div>
                )}
                <div>
                  <label className="field-label">Add Stock Item</label>
                  <select
                    className="input"
                    value=""
                    onChange={(e) => {
                      const p = products.find((x) => x.id === e.target.value);
                      if (!p) return;
                      setInvItems((prev) => [
                        ...prev,
                        {
                          productId: p.id,
                          sku: p.sku,
                          name: p.name,
                          category: p.category,
                          unit: p.unit,
                          qty: 1,
                          unitPrice: p.sellingPrice,
                          costPrice: p.costPrice,
                          lineTotal: p.sellingPrice,
                        },
                      ]);
                    }}
                  >
                    <option value="">+ Select product to add line...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} · {p.name} — {money(p.sellingPrice)}/{p.unit}
                      </option>
                    ))}
                  </select>
                </div>
                {invItems.length > 0 && (
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th style={{ width: 80 }}>Qty</th>
                        <th className="num" style={{ width: 110 }}>Rate</th>
                        <th className="num">Total</th>
                        <th style={{ width: 40 }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {invItems.map((it, idx) => (
                        <tr key={`${it.productId}-${idx}`}>
                          <td>{it.name}</td>
                          <td>
                            <input
                              type="number"
                              min={1}
                              className="input"
                              value={it.qty}
                              onChange={(e) => {
                                const q = Math.max(1, Number(e.target.value) || 1);
                                setInvItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, qty: q, lineTotal: Number((q * row.unitPrice).toFixed(2)) }
                                      : row
                                  )
                                );
                              }}
                            />
                          </td>
                          <td className="num">{money(it.unitPrice)}</td>
                          <td className="num" style={{ fontWeight: 700 }}>{money(it.lineTotal)}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setInvItems((prev) => prev.filter((_, i) => i !== idx))}
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setInvModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Post Invoice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Linked Record Payment for Invoice Modal */}
      {payInvTarget && onRecordInvoicePayment && (
        <div className="modal-backdrop" onClick={() => setPayInvTarget(null)}>
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>
                Record Payment — {payInvTarget.invoiceNumber}
              </h3>
              <button className="btn btn-sm" onClick={() => setPayInvTarget(null)}>
                Close
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await onRecordInvoicePayment({
                  sale: payInvTarget,
                  amount: Math.max(0.01, Number(payInvAmount) || 0),
                  method: payInvMethod,
                  reference: payInvRef,
                  bankAccountId: payInvBankId || undefined,
                });
                if (ok) {
                  onNotify(
                    `Recorded payment of ${money(payInvAmount)} against ${payInvTarget.invoiceNumber}.`
                  );
                  setPayInvTarget(null);
                }
              }}
            >
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Customer: <strong>{payInvTarget.customerName}</strong> · Invoice Total:{' '}
                  <strong>{money(payInvTarget.total)}</strong>
                </div>
                <div>
                  <label className="field-label">Amount Received (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    className="input mono"
                    value={payInvAmount}
                    onChange={(e) => setPayInvAmount(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="field-label">Payment Method</label>
                  <select
                    className="input"
                    value={payInvMethod}
                    onChange={(e) => setPayInvMethod(e.target.value)}
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash (USD)">Cash (USD)</option>
                    <option value="EcoCash / Mobile">EcoCash / Mobile</option>
                    <option value="Cash (ZWG)">Cash (ZWG)</option>
                  </select>
                </div>
                {bankAccounts.length > 0 && (
                  <div>
                    <label className="field-label">Deposit To Bank / Till Account</label>
                    <select
                      className="input"
                      value={payInvBankId}
                      onChange={(e) => setPayInvBankId(e.target.value)}
                    >
                      <option value="">— Do not post to Banking —</option>
                      {bankAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.accountName} ({a.currency})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="field-label">Reference #</label>
                  <input
                    className="input"
                    placeholder="POP / EFT / Receipt Ref"
                    value={payInvRef}
                    onChange={(e) => setPayInvRef(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setPayInvTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Confirm & Mark Paid
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
