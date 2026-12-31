import React, { useState } from 'react';
import { CheckCircle2, Play, Plus } from 'lucide-react';
import type {
  CreditNote,
  CurrencyCode,
  PaymentRecord,
  RecurringTemplate,
  ShopSettings,
  Supplier,
  VendorBill,
} from '../types';
import { formatMoney, generateDocNumber } from '../utils/format';

export type PurchasesSubView =
  | 'bills'
  | 'recurring_bills'
  | 'recurring_expenses'
  | 'payments_made'
  | 'vendor_credits';

interface PurchasesLedgerViewProps {
  mode: PurchasesSubView;
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  suppliers: Supplier[];
  bills: VendorBill[];
  payments: PaymentRecord[];
  creditNotes: CreditNote[];
  recurringTemplates: RecurringTemplate[];
  onSaveBill: (
    bill: Omit<VendorBill, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onRecordPayment: (
    pmt: Omit<PaymentRecord, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onSaveCreditNote: (
    note: Omit<CreditNote, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onApplyCreditNote: (
    note: CreditNote,
    targetBillId?: string
  ) => Promise<boolean>;
  onSaveRecurring: (
    tpl: Omit<RecurringTemplate, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onRunRecurring: (tpl: RecurringTemplate) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

export const PurchasesLedgerView: React.FC<PurchasesLedgerViewProps> = ({
  mode,
  settings,
  displayCurrency,
  suppliers,
  bills,
  payments,
  creditNotes,
  recurringTemplates,
  onSaveBill,
  onRecordPayment,
  onSaveCreditNote,
  onApplyCreditNote,
  onSaveRecurring,
  onRunRecurring,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  // Bill modal
  const [billModal, setBillModal] = useState(false);
  const [vendorName, setVendorName] = useState(suppliers[0]?.name || '');
  const [billRef, setBillRef] = useState('');
  const [billDesc, setBillDesc] = useState('');
  const [billTotal, setBillTotal] = useState(0);
  const [billDue, setBillDue] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );

  // Pay Bill modal
  const [payBillModal, setPayBillModal] = useState(false);
  const [payBillId, setPayBillId] = useState('');
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('');

  // Vendor Credit modal
  const [vcModal, setVcModal] = useState(false);
  const [vcVendor, setVcVendor] = useState(suppliers[0]?.name || '');
  const [vcAmount, setVcAmount] = useState(0);
  const [vcReason, setVcReason] = useState('');

  // Recurring modal (bill or expense)
  const [recModal, setRecModal] = useState(false);
  const [recName, setRecName] = useState('');
  const [recParty, setRecParty] = useState(suppliers[0]?.name || '');
  const [recCat, setRecCat] = useState('Shop Rent & Rates');
  const [recFreq, setRecFreq] = useState<'Weekly' | 'Monthly' | 'Quarterly'>(
    'Monthly'
  );
  const [recAmount, setRecAmount] = useState(0);
  const [recNextDate, setRecNextDate] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );

  const openBills = bills.filter((b) => b.status !== 'Paid');
  const paymentsMade = payments.filter((p) => p.direction === 'made');
  const vendorCredits = creditNotes.filter((c) => c.kind === 'vendor_credit');
  const recurringItems = recurringTemplates.filter((r) =>
    mode === 'recurring_expenses' ? r.kind === 'expense' : r.kind === 'bill'
  );

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = generateDocNumber('BILL');
    const ok = await onSaveBill({
      billNumber: num,
      vendorName: vendorName || suppliers[0]?.name || 'Vendor',
      billDate: new Date().toISOString().slice(0, 10),
      dueDate: billDue,
      branch: settings.branches[0] || 'Main Yard',
      reference: billRef.trim() || undefined,
      description: billDesc.trim(),
      total: Number(billTotal),
      balanceDue: Number(billTotal),
      status: 'Open',
    });
    if (ok) {
      setBillModal(false);
      setBillDesc('');
      setBillRef('');
      setBillTotal(0);
      onNotify(`Entered vendor bill ${num}.`);
    }
  };

  const handleSavePayMade = async (e: React.FormEvent) => {
    e.preventDefault();
    const bill = bills.find((b) => b.id === payBillId);
    if (!bill || payAmount <= 0) return;
    const num = generateDocNumber('PMD');
    const ok = await onRecordPayment({
      paymentNumber: num,
      direction: 'made',
      date: new Date().toISOString().slice(0, 10),
      partyName: bill.vendorName,
      documentId: bill.id,
      documentNumber: bill.billNumber,
      method: payMethod,
      reference: payRef.trim() || undefined,
      amount: Number(payAmount),
    });
    if (ok) {
      setPayBillModal(false);
      setPayAmount(0);
      setPayRef('');
      onNotify(`Recorded payment ${num} for ${bill.billNumber}.`);
    }
  };

  const handleSaveVendorCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = generateDocNumber('VC');
    const ok = await onSaveCreditNote({
      noteNumber: num,
      kind: 'vendor_credit',
      date: new Date().toISOString().slice(0, 10),
      partyName: vcVendor || suppliers[0]?.name || 'Vendor',
      reason: vcReason.trim(),
      amount: Number(vcAmount),
      remainingAmount: Number(vcAmount),
      status: 'Open',
    });
    if (ok) {
      setVcModal(false);
      setVcAmount(0);
      setVcReason('');
      onNotify(`Recorded Vendor Credit ${num}.`);
    }
  };

  const handleSaveRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    const kind = mode === 'recurring_expenses' ? 'expense' : 'bill';
    const ok = await onSaveRecurring({
      profileName: recName.trim(),
      kind,
      partyName: recParty.trim() || 'Vendor',
      category: recCat,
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
      onNotify(`Saved recurring ${kind} profile.`);
    }
  };

  return (
    <div>
      {/* 1. VENDOR BILLS */}
      {mode === 'bills' && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Bills ({bills.length})</h2>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setVendorName(suppliers[0]?.name || '');
                setBillModal(true);
              }}
            >
              <Plus size={14} /> New Bill
            </button>
          </div>
          <div className="table-wrap">
            {bills.length === 0 ? (
              <div className="empty-state">
                <h3>No vendor bills recorded</h3>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Bill #</th>
                    <th>Vendor & Details</th>
                    <th>Due Date</th>
                    <th className="num">Total</th>
                    <th className="num">Balance Due</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((b) => (
                    <tr key={b.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {b.billNumber}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{b.vendorName}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {b.description}
                        </div>
                      </td>
                      <td className="mono">{b.dueDate}</td>
                      <td className="num">{money(b.total)}</td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {money(b.balanceDue)}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            b.status === 'Paid'
                              ? 'badge-success'
                              : b.status === 'Partially Paid'
                                ? 'badge-info'
                                : 'badge-warning'
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {b.status !== 'Paid' && (
                          <button
                            className="btn btn-sm btn-dark"
                            onClick={() => {
                              setPayBillId(b.id);
                              setPayAmount(b.balanceDue);
                              setPayBillModal(true);
                            }}
                          >
                            Record Payment
                          </button>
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

      {/* 2. RECURRING BILLS / RECURRING EXPENSES */}
      {(mode === 'recurring_bills' || mode === 'recurring_expenses') && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              {mode === 'recurring_expenses'
                ? `Recurring Expenses (${recurringItems.length})`
                : `Recurring Bills (${recurringItems.length})`}
            </h2>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => setRecModal(true)}
            >
              <Plus size={14} /> New{' '}
              {mode === 'recurring_expenses'
                ? 'Recurring Expense'
                : 'Recurring Bill'}
            </button>
          </div>
          <div className="table-wrap">
            {recurringItems.length === 0 ? (
              <div className="empty-state">
                <h3>No recurring schedules yet</h3>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Profile Name</th>
                    <th>Vendor / Payee</th>
                    <th>Category</th>
                    <th>Frequency</th>
                    <th>Next Date</th>
                    <th className="num">Amount</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recurringItems.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.profileName}</td>
                      <td>{r.partyName}</td>
                      <td>{r.category}</td>
                      <td>{r.frequency}</td>
                      <td className="mono">{r.nextRunDate}</td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {money(r.amount)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={async () => {
                            const ok = await onRunRecurring(r);
                            if (ok)
                              onNotify(`Posted ${r.kind} for "${r.profileName}".`);
                          }}
                        >
                          <Play size={12} /> Post Now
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

      {/* 3. PAYMENTS MADE */}
      {mode === 'payments_made' && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              Payments Made ({paymentsMade.length})
            </h2>
            <button
              className="btn btn-primary btn-sm"
              disabled={openBills.length === 0}
              onClick={() => {
                if (openBills[0]) {
                  setPayBillId(openBills[0].id);
                  setPayAmount(openBills[0].balanceDue);
                }
                setPayBillModal(true);
              }}
            >
              <Plus size={14} /> Record Vendor Payment
            </button>
          </div>
          <div className="table-wrap">
            {paymentsMade.length === 0 ? (
              <div className="empty-state">
                <h3>No vendor payments recorded</h3>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Payment #</th>
                    <th>Date</th>
                    <th>Vendor</th>
                    <th>Bill #</th>
                    <th>Method</th>
                    <th>Reference</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {paymentsMade.map((p) => (
                    <tr key={p.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {p.paymentNumber}
                      </td>
                      <td className="mono">{p.date}</td>
                      <td style={{ fontWeight: 500 }}>{p.partyName}</td>
                      <td className="mono">{p.documentNumber || '—'}</td>
                      <td>{p.method}</td>
                      <td className="mono">{p.reference || '—'}</td>
                      <td className="num" style={{ fontWeight: 700 }}>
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

      {/* 4. VENDOR CREDITS */}
      {mode === 'vendor_credits' && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              Vendor Credits ({vendorCredits.length})
            </h2>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setVcVendor(suppliers[0]?.name || '');
                setVcModal(true);
              }}
            >
              <Plus size={14} /> New Vendor Credit
            </button>
          </div>
          <div className="table-wrap">
            {vendorCredits.length === 0 ? (
              <div className="empty-state">
                <h3>No vendor credits recorded</h3>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Credit #</th>
                    <th>Date</th>
                    <th>Vendor</th>
                    <th>Reason</th>
                    <th className="num">Amount</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {vendorCredits.map((vc) => {
                    const matchingBill = openBills.find(
                      (b) => b.vendorName === vc.partyName
                    );
                    return (
                      <tr key={vc.id}>
                        <td className="mono" style={{ fontWeight: 600 }}>
                          {vc.noteNumber}
                        </td>
                        <td className="mono">{vc.date}</td>
                        <td style={{ fontWeight: 500 }}>{vc.partyName}</td>
                        <td style={{ fontSize: 12.5 }}>{vc.reason}</td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {money(vc.amount)}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              vc.status === 'Applied'
                                ? 'badge-success'
                                : 'badge-warning'
                            }`}
                          >
                            {vc.status}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {vc.status === 'Open' ? (
                            <button
                              className="btn btn-sm btn-dark"
                              onClick={async () => {
                                const ok = await onApplyCreditNote(
                                  vc,
                                  matchingBill?.id
                                );
                                if (ok)
                                  onNotify(
                                    matchingBill
                                      ? `Applied ${vc.noteNumber} against ${matchingBill.billNumber}.`
                                      : `Marked ${vc.noteNumber} as applied.`
                                  );
                              }}
                            >
                              <CheckCircle2 size={13} />{' '}
                              {matchingBill
                                ? `Apply to ${matchingBill.billNumber}`
                                : 'Mark Applied'}
                            </button>
                          ) : (
                            <span className="badge badge-neutral">Applied</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* New Bill Modal */}
      {billModal && (
        <div className="modal-backdrop" onClick={() => setBillModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>New Vendor Bill</h3>
              <button className="btn btn-sm" onClick={() => setBillModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleSaveBill}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label>Vendor</label>
                    <select
                      className="select"
                      value={vendorName}
                      onChange={(e) => setVendorName(e.target.value)}
                    >
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Due Date</label>
                    <input
                      type="date"
                      className="input mono"
                      value={billDue}
                      onChange={(e) => setBillDue(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Description</label>
                    <input
                      className="input"
                      placeholder="e.g., 200 bags PC15 Cement Invoice"
                      value={billDesc}
                      onChange={(e) => setBillDesc(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Vendor Invoice Ref #</label>
                    <input
                      className="input mono"
                      value={billRef}
                      onChange={(e) => setBillRef(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Bill Total (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      className="input mono"
                      value={billTotal}
                      onChange={(e) => setBillTotal(Number(e.target.value))}
                      required
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setBillModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Bill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pay Bill Modal */}
      {payBillModal && (
        <div className="modal-backdrop" onClick={() => setPayBillModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Record Vendor Payment</h3>
              <button
                className="btn btn-sm"
                onClick={() => setPayBillModal(false)}
              >
                Close
              </button>
            </div>
            <form onSubmit={handleSavePayMade}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Select Open Bill</label>
                    <select
                      className="select"
                      value={payBillId}
                      onChange={(e) => {
                        setPayBillId(e.target.value);
                        const b = bills.find((x) => x.id === e.target.value);
                        if (b) setPayAmount(b.balanceDue);
                      }}
                      required
                    >
                      {openBills.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.billNumber} — {b.vendorName} (Due: {money(b.balanceDue)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Payment Amount (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      className="input mono"
                      value={payAmount}
                      onChange={(e) => setPayAmount(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Paid Through</label>
                    <select
                      className="select"
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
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
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setPayBillModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Post Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Vendor Credit Modal */}
      {vcModal && (
        <div className="modal-backdrop" onClick={() => setVcModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>New Vendor Credit</h3>
              <button className="btn btn-sm" onClick={() => setVcModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleSaveVendorCredit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label>Vendor</label>
                    <select
                      className="select"
                      value={vcVendor}
                      onChange={(e) => setVcVendor(e.target.value)}
                    >
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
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
                      value={vcAmount}
                      onChange={(e) => setVcAmount(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Reason</label>
                    <input
                      className="input"
                      placeholder="e.g., Damaged bags / short delivery credit"
                      value={vcReason}
                      onChange={(e) => setVcReason(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setVcModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Vendor Credit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Recurring Expense / Bill Modal */}
      {recModal && (
        <div className="modal-backdrop" onClick={() => setRecModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>
                New{' '}
                {mode === 'recurring_expenses'
                  ? 'Recurring Expense'
                  : 'Recurring Bill'}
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
                      placeholder="e.g., Warehouse Rent / Electricity"
                      value={recName}
                      onChange={(e) => setRecName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Vendor / Payee</label>
                    <input
                      className="input"
                      value={recParty}
                      onChange={(e) => setRecParty(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Category</label>
                    <select
                      className="select"
                      value={recCat}
                      onChange={(e) => setRecCat(e.target.value)}
                    >
                      <option value="Shop Rent & Rates">Shop Rent & Rates</option>
                      <option value="Electricity & Water">Electricity & Water</option>
                      <option value="Delivery Diesel & Fleet">Delivery Diesel & Fleet</option>
                      <option value="Security & Internet">Security & Internet</option>
                      <option value="General Office">General Office</option>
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
                    <label>Amount (USD)</label>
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
                    <label>Next Scheduled Date</label>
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
                  Save Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
