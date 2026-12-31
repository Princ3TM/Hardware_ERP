import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  Circle,
  Landmark,
  Plus,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import type {
  BankAccount,
  BankTransaction,
  CurrencyCode,
  ShopSettings,
} from '../types';
import { formatMoney } from '../utils/format';

interface BankingViewProps {
  bankAccounts: BankAccount[];
  bankTransactions: BankTransaction[];
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  onSaveAccount: (
    account: Omit<BankAccount, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onRecordTransaction: (
    tx: Omit<BankTransaction, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onToggleReconciled: (tx: BankTransaction) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

export const BankingView: React.FC<BankingViewProps> = ({
  bankAccounts,
  bankTransactions,
  settings,
  displayCurrency,
  onSaveAccount,
  onRecordTransaction,
  onToggleReconciled,
  onNotify,
}) => {
  const [selectedAccountId, setSelectedAccountId] = useState<string>('ALL');
  const [showAccModal, setShowAccModal] = useState(false);
  const [showTxModal, setShowTxModal] = useState(false);
  const [saving, setSaving] = useState(false);

  // Account form
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<BankAccount['accountType']>('Bank');
  const [accCurrency, setAccCurrency] = useState<CurrencyCode>('USD');
  const [accNumber, setAccNumber] = useState('');
  const [accBranch, setAccBranch] = useState(settings.branches[0] || 'Main Yard');
  const [accOpening, setAccOpening] = useState('0');

  // Transaction form
  const [txType, setTxType] = useState<BankTransaction['type']>('Transfer');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [txFromId, setTxFromId] = useState(bankAccounts[0]?.id || '');
  const [txToId, setTxToId] = useState(bankAccounts[1]?.id || '');
  const [txAmount, setTxAmount] = useState('');
  const [txFxRate, setTxFxRate] = useState(String(settings.exchangeRate || 26.5));
  const [txRef, setTxRef] = useState('');
  const [txDesc, setTxDesc] = useState('');

  const money = (usd: number) =>
    formatMoney(usd, displayCurrency, settings.exchangeRate);

  const totals = useMemo(() => {
    const usdEquiv = bankAccounts.reduce((sum, a) => {
      const inUsd =
        a.currency === 'ZWG'
          ? a.currentBalance / Math.max(1, settings.exchangeRate)
          : a.currentBalance;
      return sum + inUsd;
    }, 0);
    const reconciledCount = bankTransactions.filter((t) => t.reconciled).length;
    const unreconciledCount = bankTransactions.length - reconciledCount;
    return { usdEquiv, reconciledCount, unreconciledCount };
  }, [bankAccounts, bankTransactions, settings.exchangeRate]);

  const filteredTx = useMemo(() => {
    return bankTransactions
      .filter(
        (t) =>
          selectedAccountId === 'ALL' ||
          t.accountId === selectedAccountId ||
          t.toAccountId === selectedAccountId
      )
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [bankTransactions, selectedAccountId]);

  const fromAcc = bankAccounts.find((a) => a.id === txFromId);
  const toAcc = bankAccounts.find((a) => a.id === txToId);

  const computedConverted = useMemo(() => {
    const amt = Number(txAmount) || 0;
    const rate = Math.max(0.01, Number(txFxRate) || settings.exchangeRate);
    if (txType !== 'FX Conversion' || !fromAcc || !toAcc) return amt;
    if (fromAcc.currency === 'ZWG' && toAcc.currency === 'USD') {
      return Number((amt / rate).toFixed(2));
    }
    if (fromAcc.currency === 'USD' && toAcc.currency === 'ZWG') {
      return Number((amt * rate).toFixed(2));
    }
    return amt;
  }, [txAmount, txFxRate, txType, fromAcc, toAcc, settings.exchangeRate]);

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    setSaving(true);
    const bal = Math.max(0, Number(accOpening) || 0);
    const ok = await onSaveAccount({
      accountName: accName.trim(),
      accountType: accType,
      currency: accCurrency,
      accountNumber: accNumber.trim() || undefined,
      branch: accBranch,
      openingBalance: bal,
      currentBalance: bal,
      active: true,
    });
    setSaving(false);
    if (ok) {
      setShowAccModal(false);
      setAccName('');
      setAccNumber('');
      setAccOpening('0');
      onNotify(`Added ${accName.trim()} to Banking.`);
    }
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const src = bankAccounts.find((a) => a.id === txFromId);
    const amt = Number(txAmount);
    if (!src || !amt || amt <= 0) return;
    const dst =
      txType === 'Transfer' || txType === 'FX Conversion'
        ? bankAccounts.find((a) => a.id === txToId)
        : undefined;
    if ((txType === 'Transfer' || txType === 'FX Conversion') && (!dst || dst.id === src.id)) {
      onNotify('Select a different destination account.');
      return;
    }

    setSaving(true);
    const txNo = `BTX-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const ok = await onRecordTransaction({
      txNumber: txNo,
      date: txDate,
      type: txType,
      accountId: src.id,
      accountName: src.accountName,
      toAccountId: dst?.id,
      toAccountName: dst?.accountName,
      amount: amt,
      currency: src.currency,
      fxRate: txType === 'FX Conversion' ? Number(txFxRate) || settings.exchangeRate : undefined,
      convertedAmount: txType === 'FX Conversion' ? computedConverted : undefined,
      reference: txRef.trim() || undefined,
      description:
        txDesc.trim() ||
        `${txType} ${src.accountName}${dst ? ` → ${dst.accountName}` : ''}`,
      reconciled: false,
    });
    setSaving(false);
    if (ok) {
      setShowTxModal(false);
      setTxAmount('');
      setTxRef('');
      setTxDesc('');
      onNotify(`Posted ${txNo} (${txType}). Balances updated.`);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Total Cash & Bank (USD Equiv.)</div>
          <div className="kpi-value">{money(totals.usdEquiv)}</div>
          <div className="kpi-sub">{bankAccounts.length} active accounts</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Reconciled Entries</div>
          <div className="kpi-value" style={{ color: 'var(--success)' }}>
            {totals.reconciledCount}
          </div>
          <div className="kpi-sub">Matched against statements</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Unreconciled Entries</div>
          <div className="kpi-value" style={{ color: totals.unreconciledCount > 0 ? 'var(--warning)' : 'var(--text-primary)' }}>
            {totals.unreconciledCount}
          </div>
          <div className="kpi-sub">Click status pill to reconcile</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Shop FX Rate</div>
          <div className="kpi-value">1 USD = {settings.exchangeRate} ZiG</div>
          <div className="kpi-sub">Used for USD ↔ ZiG conversions</div>
        </div>
      </div>

      {/* Account Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
        {bankAccounts.map((acc) => {
          const isSelected = selectedAccountId === acc.id;
          return (
            <div
              key={acc.id}
              onClick={() =>
                setSelectedAccountId(isSelected ? 'ALL' : acc.id)
              }
              style={{
                background: 'var(--bg-card)',
                border: `1.5px solid ${isSelected ? 'var(--accent)' : 'var(--border)'}`,
                borderRadius: 12,
                padding: 14,
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span className="badge neutral">{acc.accountType}</span>
                <span className="badge info">{acc.currency}</span>
              </div>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 2 }}>
                {acc.accountName}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
                {acc.accountNumber ? `Acc: ${acc.accountNumber}` : acc.branch || 'All Branches'}
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                {acc.currency === 'ZWG'
                  ? `ZiG ${acc.currentBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                  : `$${acc.currentBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
              </div>
            </div>
          );
        })}
      </div>

      {/* Register */}
      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Landmark size={18} />
            <h3 style={{ margin: 0 }}>
              Bank & Till Register{' '}
              {selectedAccountId !== 'ALL' && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setSelectedAccountId('ALL')}
                >
                  Show All Accounts
                </button>
              )}
            </h3>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowAccModal(true)}
            >
              <Plus size={14} /> Add Account
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                if (!txFromId && bankAccounts[0]) setTxFromId(bankAccounts[0].id);
                if (!txToId && bankAccounts[1]) setTxToId(bankAccounts[1].id);
                setShowTxModal(true);
              }}
            >
              <ArrowLeftRight size={14} /> Record Transfer / FX / Entry
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Tx #</th>
                <th>Date</th>
                <th>Type</th>
                <th>Account / Flow</th>
                <th>Description</th>
                <th className="num">Amount</th>
                <th>Reconciled</th>
              </tr>
            </thead>
            <tbody>
              {filteredTx.map((tx) => (
                <tr key={tx.id}>
                  <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                    {tx.txNumber}
                  </td>
                  <td>{tx.date}</td>
                  <td>
                    <span
                      className={`badge ${
                        tx.type === 'Deposit'
                          ? 'success'
                          : tx.type === 'Withdrawal'
                          ? 'danger'
                          : tx.type === 'FX Conversion'
                          ? 'warning'
                          : 'info'
                      }`}
                    >
                      {tx.type}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{tx.accountName}</div>
                    {tx.toAccountName && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        → {tx.toAccountName}
                        {tx.fxRate ? ` (@ ${tx.fxRate})` : ''}
                      </div>
                    )}
                  </td>
                  <td>
                    <div>{tx.description}</div>
                    {tx.reference && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        Ref: {tx.reference}
                      </div>
                    )}
                  </td>
                  <td className="num" style={{ fontWeight: 700 }}>
                    {tx.currency === 'ZWG'
                      ? `ZiG ${tx.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                      : `$${tx.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
                    {tx.convertedAmount !== undefined && (
                      <div style={{ fontSize: 11, color: 'var(--success)' }}>
                        → {tx.currency === 'ZWG' ? `$${tx.convertedAmount.toFixed(2)}` : `ZiG ${tx.convertedAmount.toFixed(2)}`}
                      </div>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => onToggleReconciled(tx)}
                      style={{
                        color: tx.reconciled ? 'var(--success)' : 'var(--text-muted)',
                      }}
                    >
                      {tx.reconciled ? (
                        <>
                          <CheckCircle2 size={14} /> Reconciled
                        </>
                      ) : (
                        <>
                          <Circle size={14} /> Pending
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
              {filteredTx.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No bank or cash transactions recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Account Modal */}
      {showAccModal && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Building2 size={17} /> Add Bank / Cash Account
              </h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAccModal(false)}>
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveAccount} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label">Account Name</label>
                <input
                  className="input"
                  required
                  placeholder="e.g. Stanbic Nostro FCA (USD)"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label">Account Type</label>
                  <select
                    className="input"
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as BankAccount['accountType'])}
                  >
                    <option value="Bank">Bank</option>
                    <option value="Cash Till">Cash Till</option>
                    <option value="Mobile Money">Mobile Money</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Currency</label>
                  <select
                    className="input"
                    value={accCurrency}
                    onChange={(e) => setAccCurrency(e.target.value as CurrencyCode)}
                  >
                    <option value="USD">USD ($)</option>
                    <option value="ZWG">ZiG (ZWG)</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label">Account / Merchant #</label>
                  <input
                    className="input"
                    placeholder="Optional"
                    value={accNumber}
                    onChange={(e) => setAccNumber(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label">Opening Balance</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="input"
                    value={accOpening}
                    onChange={(e) => setAccOpening(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="field-label">Branch</label>
                <select
                  className="input"
                  value={accBranch}
                  onChange={(e) => setAccBranch(e.target.value)}
                >
                  {settings.branches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                  <option value="Head Office">Head Office</option>
                </select>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowAccModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  <Wallet size={14} /> {saving ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Transaction Modal */}
      {showTxModal && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: 500 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <RefreshCw size={17} /> Record Bank / Till Transaction
              </h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowTxModal(false)}>
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveTx} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label">Transaction Type</label>
                  <select
                    className="input"
                    value={txType}
                    onChange={(e) => setTxType(e.target.value as BankTransaction['type'])}
                  >
                    <option value="Transfer">Inter-Account Transfer</option>
                    <option value="FX Conversion">USD ↔ ZiG FX Conversion</option>
                    <option value="Deposit">Deposit / Cash In</option>
                    <option value="Withdrawal">Withdrawal / Cash Out</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Date</label>
                  <input
                    type="date"
                    className="input"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="field-label">
                  {txType === 'Deposit' ? 'Target Account' : 'From Account'}
                </label>
                <select
                  className="input"
                  value={txFromId}
                  onChange={(e) => setTxFromId(e.target.value)}
                >
                  {bankAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({a.currency} {a.currentBalance.toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>
              {(txType === 'Transfer' || txType === 'FX Conversion') && (
                <div>
                  <label className="field-label">To Account</label>
                  <select
                    className="input"
                    value={txToId}
                    onChange={(e) => setTxToId(e.target.value)}
                  >
                    {bankAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.accountName} ({a.currency} {a.currentBalance.toFixed(2)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: txType === 'FX Conversion' ? '1fr 1fr' : '1fr', gap: 10 }}>
                <div>
                  <label className="field-label">
                    Amount ({fromAcc?.currency || 'USD'})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    className="input"
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                  />
                </div>
                {txType === 'FX Conversion' && (
                  <div>
                    <label className="field-label">FX Rate (ZiG per 1 USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      className="input"
                      value={txFxRate}
                      onChange={(e) => setTxFxRate(e.target.value)}
                    />
                  </div>
                )}
              </div>
              {txType === 'FX Conversion' && Number(txAmount) > 0 && toAcc && (
                <div className="badge info" style={{ padding: '8px 12px', fontSize: 12.5 }}>
                  Destination receives: {toAcc.currency} {computedConverted.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label">Reference</label>
                  <input
                    className="input"
                    placeholder="Slip / Ref #"
                    value={txRef}
                    onChange={(e) => setTxRef(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label">Description</label>
                  <input
                    className="input"
                    placeholder="e.g. Daily till banking"
                    value={txDesc}
                    onChange={(e) => setTxDesc(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowTxModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Posting...' : 'Post Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
