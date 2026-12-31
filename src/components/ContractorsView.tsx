import React, { useState } from 'react';
import { CreditCard, DollarSign, FileText, Plus, Printer } from 'lucide-react';
import type {
  Contractor,
  CreditNote,
  CurrencyCode,
  PaymentRecord,
  Sale,
  ShopSettings,
} from '../types';
import { formatMoney } from '../utils/format';

interface ContractorsViewProps {
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  contractors: Contractor[];
  sales?: Sale[];
  creditNotes?: CreditNote[];
  payments?: PaymentRecord[];
  onSaveContractor: (
    contractor: Omit<Contractor, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

export const ContractorsView: React.FC<ContractorsViewProps> = ({
  settings,
  displayCurrency,
  contractors,
  sales = [],
  creditNotes = [],
  payments = [],
  onSaveContractor,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [addModal, setAddModal] = useState(false);
  const [statementTarget, setStatementTarget] = useState<Contractor | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [activeSite, setActiveSite] = useState('');
  const [creditLimit, setCreditLimit] = useState(5000);
  const [paymentTermsDays, setPaymentTermsDays] = useState(30);

  const [payTarget, setPayTarget] = useState<Contractor | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('');

  const handleAddContractor = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onSaveContractor({
      companyName: companyName.trim(),
      contactPerson: contactPerson.trim(),
      phone: phone.trim(),
      activeSite: activeSite.trim() || 'Harare Project Site',
      creditLimit: Number(creditLimit) || 0,
      currentBalance: 0,
      paymentTermsDays: Number(paymentTermsDays) || 30,
      lastActivityDate: new Date().toISOString().slice(0, 10),
      payments: [],
    });
    if (ok) {
      setAddModal(false);
      setCompanyName('');
      setContactPerson('');
      setPhone('');
      setActiveSite('');
      onNotify(`Opened trade credit account for ${companyName}.`);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amt = Number(payAmount) || 0;
    if (amt <= 0) return;

    const newBalance = Math.max(
      0,
      Number((payTarget.currentBalance - amt).toFixed(2))
    );
    const today = new Date().toISOString().slice(0, 10);
    const { id, ownerId: _o, orgId: _g, ...rest } = payTarget;
    const ok = await onSaveContractor(
      {
        ...rest,
        currentBalance: newBalance,
        lastActivityDate: today,
        payments: [
          {
            id: `pay-${Date.now()}`,
            date: today,
            amount: amt,
            method: payMethod,
            reference: payRef.trim() || 'Counter Payment',
          },
          ...(payTarget.payments || []),
        ],
      },
      id
    );
    if (ok) {
      setPayTarget(null);
      setPayAmount(0);
      setPayRef('');
      onNotify(`Recorded ${money(amt)} payment for ${payTarget.companyName}.`);
    }
  };

  return (
    <div>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CreditCard size={17} color="#d45d1e" />
              Contractor Credit Accounts
            </h2>
            <p className="panel-subtitle">
              Manage builder credit limits, site exposure, payment terms, and settlement ledgers
            </p>
          </div>
          <button className="btn btn-primary" onClick={() => setAddModal(true)}>
            <Plus size={15} /> New Contractor Account
          </button>
        </div>

        <div className="panel-body">
          {contractors.length === 0 ? (
            <div className="empty-state">
              <h3>No contractor accounts yet</h3>
              <p>Add regular builders and civil contractors to invoice on Net 14 / Net 30 trade terms.</p>
            </div>
          ) : (
            <div className="grid-3">
              {contractors.map((c) => {
                const utilPct =
                  c.creditLimit > 0
                    ? Math.min(100, (c.currentBalance / c.creditLimit) * 100)
                    : 0;
                const barClass =
                  utilPct >= 80 ? 'danger' : utilPct >= 60 ? 'warning' : 'success';
                return (
                  <div
                    key={c.id}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-md)',
                      padding: 16,
                      background: 'var(--bg-surface-alt)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                          {c.companyName}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                          {c.contactPerson} · {c.phone}
                        </div>
                      </div>
                      <span className="badge badge-neutral mono">
                        Net {c.paymentTermsDays}d
                      </span>
                    </div>

                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Active Site: <strong style={{ color: 'var(--text-primary)' }}>{c.activeSite}</strong>
                    </div>

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 5 }}>
                        <span>Balance Owed</span>
                        <strong className="mono">
                          {money(c.currentBalance)} / {money(c.creditLimit)}
                        </strong>
                      </div>
                      <div className="bar-track">
                        <div
                          className={`bar-fill ${barClass}`}
                          style={{ width: `${utilPct}%` }}
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                        <span>{utilPct.toFixed(0)}% utilized</span>
                        <span>Available: {money(Math.max(0, c.creditLimit - c.currentBalance))}</span>
                      </div>
                    </div>

                    {c.payments && c.payments.length > 0 && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                        Last payment: <strong className="mono">{money(c.payments[0].amount)}</strong> ({c.payments[0].date} · {c.payments[0].method})
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                      <button
                        className="btn btn-sm btn-secondary"
                        style={{ flex: 1 }}
                        onClick={() => setStatementTarget(c)}
                      >
                        <FileText size={14} /> Statement
                      </button>
                      <button
                        className="btn btn-sm btn-dark"
                        style={{ flex: 1 }}
                        onClick={() => {
                          setPayTarget(c);
                          setPayAmount(c.currentBalance);
                        }}
                      >
                        <DollarSign size={14} /> Payment
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Customer Statement Modal */}
      {statementTarget && (
        <div className="modal-backdrop" onClick={() => setStatementTarget(null)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>
                Customer Statement — {statementTarget.companyName}
              </h3>
              <div style={{ display: 'flex', gap: 8 }}>
                {statementTarget.phone && (
                  <a
                    className="btn btn-sm btn-success"
                    target="_blank"
                    rel="noreferrer"
                    href={`https://wa.me/${statementTarget.phone.replace(/[^0-9]/g, '').replace(/^0/, '263')}?text=${encodeURIComponent(
                      `Account Statement from ${settings.shopName}\nCustomer: ${statementTarget.companyName}\nCurrent Balance Due: ${money(statementTarget.currentBalance)}\nCredit Limit: ${money(statementTarget.creditLimit)}\nThank you for your business.`
                    )}`}
                  >
                    WhatsApp Statement
                  </a>
                )}
                <button className="btn btn-sm btn-primary" onClick={() => window.print()}>
                  <Printer size={13} /> Print
                </button>
                <button className="btn btn-sm" onClick={() => setStatementTarget(null)}>
                  Close
                </button>
              </div>
            </div>
            <div className="modal-body">
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
                Contact: {statementTarget.contactPerson} · {statementTarget.phone} · Site: {statementTarget.activeSite} · Terms: {statementTarget.paymentTermsDays} days
              </div>
              {(() => {
                const cSales = sales.filter(
                  (s) =>
                    s.contractorId === statementTarget.id ||
                    s.customerName.toLowerCase() === statementTarget.companyName.toLowerCase()
                );
                const cCredits = creditNotes.filter(
                  (n) =>
                    n.kind === 'customer_credit' &&
                    (n.partyId === statementTarget.id ||
                      n.partyName.toLowerCase() === statementTarget.companyName.toLowerCase())
                );
                const cPmts = payments.filter(
                  (p) =>
                    p.direction === 'received' &&
                    (p.partyId === statementTarget.id ||
                      p.partyName.toLowerCase() === statementTarget.companyName.toLowerCase())
                );
                return (
                  <>
                    <div className="kpi-grid" style={{ marginBottom: 14 }}>
                      <div className="kpi-card">
                        <div className="kpi-label">Invoices Count</div>
                        <div className="kpi-value">{cSales.length}</div>
                      </div>
                      <div className="kpi-card">
                        <div className="kpi-label">Payments Recorded</div>
                        <div className="kpi-value" style={{ color: 'var(--success)' }}>
                          {money(cPmts.reduce((s, p) => s + p.amount, 0))}
                        </div>
                      </div>
                      <div className="kpi-card">
                        <div className="kpi-label">Closing Balance Due</div>
                        <div className="kpi-value" style={{ color: statementTarget.currentBalance > 0 ? 'var(--danger)' : 'var(--success)' }}>
                          {money(statementTarget.currentBalance)}
                        </div>
                      </div>
                    </div>
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Ref #</th>
                          <th>Type</th>
                          <th className="num">Debit (+)</th>
                          <th className="num">Credit (-)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cSales.map((s) => (
                          <tr key={s.id}>
                            <td className="mono">{s.date}</td>
                            <td className="mono" style={{ fontWeight: 600 }}>{s.invoiceNumber}</td>
                            <td>Invoice ({s.status})</td>
                            <td className="num">{money(s.total)}</td>
                            <td className="num">—</td>
                          </tr>
                        ))}
                        {cCredits.map((n) => (
                          <tr key={n.id}>
                            <td className="mono">{n.date}</td>
                            <td className="mono" style={{ fontWeight: 600 }}>{n.noteNumber}</td>
                            <td>Credit Note ({n.status})</td>
                            <td className="num">—</td>
                            <td className="num" style={{ color: 'var(--success)' }}>{money(n.amount)}</td>
                          </tr>
                        ))}
                        {cPmts.map((p) => (
                          <tr key={p.id}>
                            <td className="mono">{p.date}</td>
                            <td className="mono" style={{ fontWeight: 600 }}>{p.paymentNumber}</td>
                            <td>Payment Received ({p.method})</td>
                            <td className="num">—</td>
                            <td className="num" style={{ color: 'var(--success)' }}>{money(p.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Add Contractor Modal */}
      {addModal && (
        <div className="modal-backdrop" onClick={() => setAddModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>New Contractor Trade Account</h3>
              <button className="btn btn-sm" onClick={() => setAddModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleAddContractor}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Company / Builder Name</label>
                    <input
                      className="input"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Contact Person</label>
                    <input
                      className="input"
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Phone</label>
                    <input
                      className="input"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Active Construction Site</label>
                    <input
                      className="input"
                      value={activeSite}
                      onChange={(e) => setActiveSite(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Credit Limit (USD)</label>
                    <input
                      type="number"
                      min={0}
                      className="input mono"
                      value={creditLimit}
                      onChange={(e) => setCreditLimit(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Payment Terms (Days)</label>
                    <input
                      type="number"
                      min={7}
                      className="input mono"
                      value={paymentTermsDays}
                      onChange={(e) => setPaymentTermsDays(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setAddModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Open Credit Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {payTarget && (
        <div className="modal-backdrop" onClick={() => setPayTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Record Payment — {payTarget.companyName}</h3>
              <button className="btn btn-sm" onClick={() => setPayTarget(null)}>
                Close
              </button>
            </div>
            <form onSubmit={handleRecordPayment}>
              <div className="modal-body">
                <p style={{ marginTop: 0, fontSize: 13.5 }}>
                  Current Balance: <strong className="mono">{money(payTarget.currentBalance)}</strong>
                </p>
                <div className="form-grid">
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
                    <label>Method</label>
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
                    <label>Reference / Receipt #</label>
                    <input
                      className="input mono"
                      placeholder="e.g. RTGS-90412"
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
                  onClick={() => setPayTarget(null)}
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
    </div>
  );
};
