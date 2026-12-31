import React, { useState } from 'react';
import { Banknote, CheckCircle2, Plus, Receipt, Wallet } from 'lucide-react';
import type {
  CurrencyCode,
  Expense,
  Sale,
  ShopSettings,
  TillShift,
} from '../types';
import { formatMoney, generateDocNumber } from '../utils/format';

interface CashUpsViewProps {
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  shifts: TillShift[];
  expenses: Expense[];
  sales: Sale[];
  currentUserName: string;
  onSaveShift: (
    shift: Omit<TillShift, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onSaveExpense: (
    expense: Omit<Expense, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

export const CashUpsView: React.FC<CashUpsViewProps> = ({
  settings,
  displayCurrency,
  shifts,
  expenses,
  sales,
  currentUserName,
  onSaveShift,
  onSaveExpense,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [tab, setTab] = useState<'shifts' | 'expenses'>('shifts');

  // Open Shift Modal
  const [openModal, setOpenModal] = useState(false);
  const [branch, setBranch] = useState(settings.branches[0] || 'Main Yard');
  const [floatUsd, setFloatUsd] = useState(150);
  const [floatZwg, setFloatZwg] = useState(1500);

  // Close Shift Modal
  const [closeTarget, setCloseTarget] = useState<TillShift | null>(null);
  const [cashToHq, setCashToHq] = useState(0);
  const [countedUsd, setCountedUsd] = useState(0);
  const [closeNote, setCloseNote] = useState('');

  // Expense Modal
  const [expModal, setExpModal] = useState(false);
  const [expBranch, setExpBranch] = useState(settings.branches[0] || 'Main Yard');
  const [expCat, setExpCat] = useState('Delivery Diesel & Fleet');
  const [expDesc, setExpDesc] = useState('');
  const [expPaidFrom, setExpPaidFrom] = useState('Cash (USD)');
  const [expAmount, setExpAmount] = useState(0);
  const [expRef, setExpRef] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const todayCashSalesForBranch = (b: string) =>
    sales
      .filter(
        (s) =>
          s.branch === b &&
          s.date === today &&
          (s.paymentMethod === 'Cash (USD)' || s.paymentMethod === 'Cash (ZWG)')
      )
      .reduce((sum, s) => sum + s.total, 0);

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = generateDocNumber('SHF');
    const ok = await onSaveShift({
      shiftNumber: num,
      branch,
      cashierName: currentUserName,
      openedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      openingFloatUsd: Number(floatUsd) || 0,
      openingFloatZwg: Number(floatZwg) || 0,
      cashToHqUsd: 0,
      expectedUsd: Number(floatUsd) || 0,
      status: 'Open',
    });
    if (ok) {
      setOpenModal(false);
      onNotify(`Opened till shift ${num} at ${branch}.`);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closeTarget) return;
    const expected = Number(
      (
        closeTarget.openingFloatUsd +
        todayCashSalesForBranch(closeTarget.branch) -
        (Number(cashToHq) || 0)
      ).toFixed(2)
    );
    const counted = Number(countedUsd) || 0;
    const gap = Number((counted - expected).toFixed(2));
    const { id, ownerId: _o, orgId: _g, ...rest } = closeTarget;
    const ok = await onSaveShift(
      {
        ...rest,
        closedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
        cashToHqUsd: Number(cashToHq) || 0,
        expectedUsd: expected,
        countedUsd: counted,
        gapUsd: gap,
        note: closeNote.trim() || (gap === 0 ? 'Balanced cash-up' : 'Variance noted'),
        status: 'Closed',
      },
      id
    );
    if (ok) {
      setCloseTarget(null);
      setCloseNote('');
      onNotify(`Closed ${closeTarget.shiftNumber} (Variance: ${money(gap)}).`);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = generateDocNumber('EXP');
    const ok = await onSaveExpense({
      expenseNumber: num,
      date: today,
      branch: expBranch,
      category: expCat,
      description: expDesc.trim(),
      paidFrom: expPaidFrom,
      amount: Number(expAmount) || 0,
      reference: expRef.trim() || undefined,
    });
    if (ok) {
      setExpModal(false);
      setExpDesc('');
      setExpAmount(0);
      setExpRef('');
      onNotify(`Recorded expense ${num}.`);
    }
  };

  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

  return (
    <div>
      <div className="panel">
        <div className="panel-header">
          <div className="tabs">
            <button
              className={`tab-btn ${tab === 'shifts' ? 'active' : ''}`}
              onClick={() => setTab('shifts')}
            >
              Till Cash-Ups ({shifts.length})
            </button>
            <button
              className={`tab-btn ${tab === 'expenses' ? 'active' : ''}`}
              onClick={() => setTab('expenses')}
            >
              Shop Expenses ({expenses.length} · {money(totalExpenses)})
            </button>
          </div>
          {tab === 'shifts' ? (
            <button
              className="btn btn-primary"
              onClick={() => setOpenModal(true)}
            >
              <Plus size={15} /> Open Till Shift
            </button>
          ) : (
            <button
              className="btn btn-primary"
              onClick={() => setExpModal(true)}
            >
              <Plus size={15} /> Record Expense
            </button>
          )}
        </div>

        {tab === 'shifts' ? (
          <div className="table-wrap">
            {shifts.length === 0 ? (
              <div className="empty-state">
                <h3>No till cash-ups recorded yet</h3>
                <p>Open a till shift at the start of the day to count float, track cash sent to HQ, and close with variance checks.</p>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Shift #</th>
                    <th>Branch & Cashier</th>
                    <th>Opened / Closed</th>
                    <th className="num">Opening Float</th>
                    <th className="num">Sent to HQ</th>
                    <th className="num">Expected</th>
                    <th className="num">Counted</th>
                    <th className="num">Gap</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {shifts.map((sh) => (
                    <tr key={sh.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {sh.shiftNumber}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{sh.branch}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {sh.cashierName}
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: 12 }}>
                        <div>{sh.openedAt}</div>
                        {sh.closedAt && (
                          <div style={{ color: 'var(--text-muted)' }}>{sh.closedAt}</div>
                        )}
                      </td>
                      <td className="num">{money(sh.openingFloatUsd)}</td>
                      <td className="num">{money(sh.cashToHqUsd)}</td>
                      <td className="num">{money(sh.expectedUsd)}</td>
                      <td className="num">
                        {sh.countedUsd !== undefined ? money(sh.countedUsd) : '—'}
                      </td>
                      <td className="num">
                        {sh.gapUsd !== undefined ? (
                          <span
                            className={`badge ${
                              sh.gapUsd === 0
                                ? 'badge-success'
                                : sh.gapUsd < 0
                                  ? 'badge-danger'
                                  : 'badge-warning'
                            } mono`}
                          >
                            {sh.gapUsd > 0 ? '+' : ''}
                            {money(sh.gapUsd)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            sh.status === 'Open' ? 'badge-info' : 'badge-neutral'
                          }`}
                        >
                          {sh.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {sh.status === 'Open' ? (
                          <button
                            className="btn btn-sm btn-dark"
                            onClick={() => {
                              setCloseTarget(sh);
                              setCashToHq(0);
                              const est =
                                sh.openingFloatUsd +
                                todayCashSalesForBranch(sh.branch);
                              setCountedUsd(est);
                            }}
                          >
                            <CheckCircle2 size={13} /> Cash Up & Close
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {sh.note || 'Closed'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="table-wrap">
            {expenses.length === 0 ? (
              <div className="empty-state">
                <h3>No shop expenses recorded yet</h3>
                <p>Track delivery fuel, offloading labour, rent, and utilities to see true net profit in Insights.</p>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Expense #</th>
                    <th>Date</th>
                    <th>Branch</th>
                    <th>Category</th>
                    <th>Description</th>
                    <th>Paid From</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((ex) => (
                    <tr key={ex.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {ex.expenseNumber}
                      </td>
                      <td className="mono">{ex.date}</td>
                      <td>{ex.branch}</td>
                      <td>
                        <span className="badge badge-neutral">{ex.category}</span>
                      </td>
                      <td>
                        {ex.description}
                        {ex.reference && (
                          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>
                            ({ex.reference})
                          </span>
                        )}
                      </td>
                      <td>{ex.paidFrom}</td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {money(ex.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Open Shift Modal */}
      {openModal && (
        <div className="modal-backdrop" onClick={() => setOpenModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Wallet size={17} color="#d45d1e" /> Open Till Shift
              </h3>
              <button className="btn btn-sm" onClick={() => setOpenModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleOpenShift}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Branch / Till</label>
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
                    <label>Opening Float (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className="input mono"
                      value={floatUsd}
                      onChange={(e) => setFloatUsd(Number(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label>Opening Float (ZWG)</label>
                    <input
                      type="number"
                      step="1"
                      min={0}
                      className="input mono"
                      value={floatZwg}
                      onChange={(e) => setFloatZwg(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setOpenModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Open Till
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Close Shift / Cash-Up Modal */}
      {closeTarget && (
        <div className="modal-backdrop" onClick={() => setCloseTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Banknote size={17} color="#d45d1e" /> End-of-Day Cash-Up — {closeTarget.shiftNumber}
              </h3>
              <button className="btn btn-sm" onClick={() => setCloseTarget(null)}>
                Close
              </button>
            </div>
            <form onSubmit={handleCloseShift}>
              <div className="modal-body">
                <p style={{ marginTop: 0, fontSize: 13 }}>
                  Branch: <strong>{closeTarget.branch}</strong> · Opening Float:{' '}
                  <strong className="mono">{money(closeTarget.openingFloatUsd)}</strong> · Today's Cash Sales:{' '}
                  <strong className="mono">
                    {money(todayCashSalesForBranch(closeTarget.branch))}
                  </strong>
                </p>
                <div className="form-grid">
                  <div className="field">
                    <label>Cash Sent to HQ / Safe (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className="input mono"
                      value={cashToHq}
                      onChange={(e) => setCashToHq(Number(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label>Physical Cash Counted in Drawer (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className="input mono"
                      value={countedUsd}
                      onChange={(e) => setCountedUsd(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Cash-Up Note (Required if there is a variance)</label>
                    <input
                      className="input"
                      placeholder="e.g., Balanced cash-up, banked to HQ safe"
                      value={closeNote}
                      onChange={(e) => setCloseNote(e.target.value)}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setCloseTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Close Till Shift
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Expense Modal */}
      {expModal && (
        <div className="modal-backdrop" onClick={() => setExpModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Receipt size={17} color="#d45d1e" /> Record Shop Expense
              </h3>
              <button className="btn btn-sm" onClick={() => setExpModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleAddExpense}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label>Branch</label>
                    <select
                      className="select"
                      value={expBranch}
                      onChange={(e) => setExpBranch(e.target.value)}
                    >
                      {settings.branches.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Category</label>
                    <select
                      className="select"
                      value={expCat}
                      onChange={(e) => setExpCat(e.target.value)}
                    >
                      <option value="Delivery Diesel & Fleet">Delivery Diesel & Fleet</option>
                      <option value="Yard Casual Labour">Yard Casual Labour</option>
                      <option value="Shop Rent & Rates">Shop Rent & Rates</option>
                      <option value="Electricity & Water">Electricity & Water</option>
                      <option value="Bank & EcoCash Charges">Bank & EcoCash Charges</option>
                      <option value="Repairs & Maintenance">Repairs & Maintenance</option>
                      <option value="General Office">General Office</option>
                    </select>
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Description</label>
                    <input
                      className="input"
                      placeholder="e.g., Offloading 300 bags cement"
                      value={expDesc}
                      onChange={(e) => setExpDesc(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Paid From</label>
                    <select
                      className="select"
                      value={expPaidFrom}
                      onChange={(e) => setExpPaidFrom(e.target.value)}
                    >
                      <option value="Cash (USD)">Cash (USD)</option>
                      <option value="Cash (ZWG)">Cash (ZWG)</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="EcoCash / Mobile">EcoCash / Mobile</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Amount (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      className="input mono"
                      value={expAmount}
                      onChange={(e) => setExpAmount(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Voucher / Reference (Optional)</label>
                    <input
                      className="input mono"
                      value={expRef}
                      onChange={(e) => setExpRef(e.target.value)}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setExpModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
