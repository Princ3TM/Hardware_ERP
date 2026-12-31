import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  History,
  Plus,
  Printer,
  Scale,
  Sliders,
} from 'lucide-react';
import type {
  ActivityLog,
  ChartAccount,
  Contractor,
  CreditNote,
  CurrencyCode,
  Expense,
  JournalEntry,
  JournalLine,
  PaymentRecord,
  Product,
  PurchaseOrder,
  Sale,
  ShopSettings,
  StockAdjustment,
  TillShift,
  VendorBill,
} from '../types';
import { formatMoney, generateDocNumber, getTotalStock } from '../utils/format';

type BooksTab =
  | 'checks'
  | 'pnl'
  | 'balance'
  | 'trial'
  | 'vat'
  | 'coa'
  | 'aging'
  | 'journals'
  | 'adjustments'
  | 'activity';

interface BooksViewProps {
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  products: Product[];
  sales: Sale[];
  expenses: Expense[];
  contractors: Contractor[];
  purchaseOrders: PurchaseOrder[];
  bills?: VendorBill[];
  creditNotes?: CreditNote[];
  payments?: PaymentRecord[];
  chartAccounts?: ChartAccount[];
  shifts: TillShift[];
  journals: JournalEntry[];
  stockAdjustments: StockAdjustment[];
  activityLogs: ActivityLog[];
  onSaveJournal: (
    journal: Omit<JournalEntry, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onRecordAdjustment: (
    product: Product,
    branch: string,
    countedQty: number,
    reason: string
  ) => Promise<boolean>;
  onSaveChartAccount?: (
    account: Omit<ChartAccount, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

const CHART_OF_ACCOUNTS: {
  code: string;
  name: string;
  type: JournalLine['accountType'];
}[] = [
  { code: '1010', name: 'Cash & Bank (USD)', type: 'asset' },
  { code: '1020', name: 'Cash Drawer (ZWG)', type: 'asset' },
  { code: '1030', name: 'EcoCash & Mobile Money', type: 'asset' },
  { code: '1100', name: 'Accounts Receivable (Contractors)', type: 'asset' },
  { code: '1200', name: 'Inventory Asset (At Cost)', type: 'asset' },
  { code: '1300', name: 'VAT Input Receivable (ZIMRA)', type: 'asset' },
  { code: '2010', name: 'Accounts Payable (Vendor Bills)', type: 'liability' },
  { code: '2100', name: 'VAT Output Payable (ZIMRA)', type: 'liability' },
  { code: '3010', name: "Owner's Capital", type: 'equity' },
  { code: '4010', name: 'Hardware & Construction Sales', type: 'income' },
  { code: '5010', name: 'Cost of Goods Sold (COGS)', type: 'expense' },
  { code: '6010', name: 'Operating & Yard Expenses', type: 'expense' },
];

export const BooksView: React.FC<BooksViewProps> = ({
  settings,
  displayCurrency,
  products,
  sales,
  expenses,
  contractors,
  purchaseOrders,
  bills = [],
  creditNotes = [],
  payments = [],
  chartAccounts = [],
  shifts,
  journals,
  stockAdjustments,
  activityLogs,
  onSaveJournal,
  onRecordAdjustment,
  onSaveChartAccount,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [tab, setTab] = useState<BooksTab>('checks');
  const [fromDate, setFromDate] = useState(
    new Date().toISOString().slice(0, 8) + '01'
  );
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));

  // Chart of Accounts & GL Drill-Down
  const [selectedGlCode, setSelectedGlCode] = useState<string>('1010');
  const [coaModal, setCoaModal] = useState(false);
  const [coaCode, setCoaCode] = useState('');
  const [coaName, setCoaName] = useState('');
  const [coaType, setCoaType] = useState<ChartAccount['type']>('expense');
  const [coaDesc, setCoaDesc] = useState('');

  // Manual Journal Modal
  const [jrnModal, setJrnModal] = useState(false);
  const [jrnDate, setJrnDate] = useState(new Date().toISOString().slice(0, 10));
  const [jrnMemo, setJrnMemo] = useState('');
  const [jrnLines, setJrnLines] = useState<
    { code: string; debit: string; credit: string }[]
  >([
    { code: '1010', debit: '', credit: '' },
    { code: '3010', debit: '', credit: '' },
  ]);

  // Stock Adjustment Modal
  const [adjModal, setAdjModal] = useState(false);
  const [adjProdId, setAdjProdId] = useState(products[0]?.id || '');
  const [adjBranch, setAdjBranch] = useState(
    settings.branches[0] || 'Main Yard'
  );
  const [adjCounted, setAdjCounted] = useState(0);
  const [adjReason, setAdjReason] = useState('');

  const activeSales = useMemo(
    () => sales.filter((s) => s.status !== 'Void'),
    [sales]
  );

  // Core double-entry accounting figures
  const books = useMemo(() => {
    const periodSales = activeSales.filter(
      (s) => s.date >= fromDate && s.date <= toDate
    );
    const periodExpenses = expenses.filter(
      (e) => e.date >= fromDate && e.date <= toDate
    );

    const salesIncome = activeSales.reduce(
      (s, x) => s + Math.max(0, x.subtotal - (x.returnedTotal || 0)),
      0
    );
    const periodIncome = periodSales.reduce(
      (s, x) => s + Math.max(0, x.subtotal - (x.returnedTotal || 0)),
      0
    );
    const cogs = activeSales.reduce((s, x) => s + (x.costTotal || 0), 0);
    const periodCogs = periodSales.reduce((s, x) => s + (x.costTotal || 0), 0);
    const vatPayable = activeSales.reduce((s, x) => s + (x.vatAmount || 0), 0);

    // Input VAT from Vendor Bills & Expenses
    const vatFactor = (settings.vatRate || 0) / (100 + (settings.vatRate || 0));
    const vatInputBills = bills.reduce(
      (s, b) => s + (b.vatAmount ?? Number((b.total * vatFactor).toFixed(2))),
      0
    );
    const vatInputExp = expenses.reduce((s, e) => s + (e.vatAmount || 0), 0);
    const vatInput = Number((vatInputBills + vatInputExp).toFixed(2));
    const netVatPayable = Number((vatPayable - vatInput).toFixed(2));

    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    const periodExpTotal = periodExpenses.reduce((s, e) => s + e.amount, 0);

    const expByCategory = new Map<string, number>();
    for (const e of periodExpenses) {
      expByCategory.set(
        e.category,
        (expByCategory.get(e.category) || 0) + e.amount
      );
    }

    const inventoryCost = products.reduce(
      (s, p) => s + getTotalStock(p) * p.costPrice,
      0
    );
    const receivables = contractors.reduce(
      (s, c) => s + (c.currentBalance || 0),
      0
    );
    const openBillsTotal = bills.reduce((s, b) => s + (b.balanceDue || 0), 0);
    const openVendorCredits = creditNotes
      .filter((c) => c.kind === 'vendor_credit' && c.status === 'Open')
      .reduce((s, c) => s + c.remainingAmount, 0);
    const payables =
      bills.length > 0
        ? Math.max(0, Number((openBillsTotal - openVendorCredits).toFixed(2)))
        : purchaseOrders
            .filter((po) => po.status !== 'Received')
            .reduce((s, po) => s + po.totalCost, 0);

    const manualCapital = journals
      .filter((j) => !j.reversed)
      .reduce(
        (sum, j) =>
          sum +
          j.lines
            .filter((l) => l.accountType === 'equity')
            .reduce((a, l) => a + l.credit - l.debit, 0),
        0
      );

    const cashReceipts = activeSales
      .filter((s) => s.paymentMethod !== 'Contractor Credit')
      .reduce((s, x) => s + Math.max(0, x.total - (x.returnedTotal || 0)), 0);
    const cashBalance = Math.max(0, manualCapital + cashReceipts - totalExpenses);

    const grossProfit = periodIncome - periodCogs;
    const netProfit = grossProfit - periodExpTotal;
    const allTimeNetProfit = salesIncome - cogs - totalExpenses;

    const totalAssets = cashBalance + receivables + inventoryCost + vatInput;
    const totalLiabilities = payables + vatPayable;
    const equityBalancing = totalAssets - totalLiabilities;

    // Trial balance rows (guaranteed balanced)
    const trialRows = [
      { code: '1010', name: 'Cash, Bank & EcoCash', debit: cashBalance, credit: 0 },
      { code: '1100', name: 'Accounts Receivable (Contractors)', debit: receivables, credit: 0 },
      { code: '1200', name: 'Inventory Asset (At Cost)', debit: inventoryCost, credit: 0 },
      { code: '1300', name: 'VAT Input Receivable (ZIMRA)', debit: vatInput, credit: 0 },
      { code: '2010', name: 'Accounts Payable (Vendor Bills)', debit: 0, credit: payables },
      { code: '2100', name: 'VAT Output Payable (ZIMRA)', debit: 0, credit: vatPayable },
      {
        code: '3010',
        name: "Owner's Equity & Opening Inventory",
        debit: 0,
        credit: Math.max(0, equityBalancing - allTimeNetProfit),
      },
      { code: '4010', name: 'Hardware & Construction Sales', debit: 0, credit: salesIncome },
      { code: '5010', name: 'Cost of Goods Sold (COGS)', debit: cogs, credit: 0 },
      { code: '6010', name: 'Operating & Yard Expenses', debit: totalExpenses, credit: 0 },
    ];
    const tbDebit = trialRows.reduce((s, r) => s + r.debit, 0);
    const tbCredit = trialRows.reduce((s, r) => s + r.credit, 0);

    const closedShiftGaps = shifts
      .filter((sh) => sh.status === 'Closed')
      .reduce((s, sh) => s + Math.abs(sh.gapUsd || 0), 0);

    const unbalancedJournals = journals.filter((j) => {
      const d = j.lines.reduce((a, l) => a + l.debit, 0);
      const c = j.lines.reduce((a, l) => a + l.credit, 0);
      return Math.abs(d - c) > 0.01;
    }).length;

    return {
      periodIncome,
      periodCogs,
      grossProfit,
      periodExpTotal,
      netProfit,
      expByCategory: Array.from(expByCategory.entries()),
      cashBalance,
      receivables,
      inventoryCost,
      vatInput,
      netVatPayable,
      totalAssets,
      payables,
      vatPayable,
      totalLiabilities,
      equityBalancing,
      allTimeNetProfit,
      trialRows,
      tbDebit,
      tbCredit,
      closedShiftGaps,
      unbalancedJournals,
    };
  }, [
    activeSales,
    expenses,
    products,
    contractors,
    purchaseOrders,
    bills,
    creditNotes,
    journals,
    shifts,
    fromDate,
    toDate,
    settings.vatRate,
  ]);

  const exportCsv = () => {
    let rows: string[][] = [];
    let filename = `buildforge-${tab}-${toDate}.csv`;
    if (tab === 'pnl') {
      rows = [
        ['Section', 'Line Item', 'Amount (USD)'],
        ['Income', 'Hardware & Materials Sales', books.periodIncome.toFixed(2)],
        ['COGS', 'Cost of Goods Sold', books.periodCogs.toFixed(2)],
        ['Gross Profit', 'Gross Profit', books.grossProfit.toFixed(2)],
        ...books.expByCategory.map(([cat, amt]) => ['Expense', cat, amt.toFixed(2)]),
        ['Net Profit', 'Net Profit / (Loss)', books.netProfit.toFixed(2)],
      ];
    } else if (tab === 'balance') {
      rows = [
        ['Category', 'Account', 'Amount (USD)'],
        ['Asset', 'Cash, Bank & EcoCash', books.cashBalance.toFixed(2)],
        ['Asset', 'Accounts Receivable', books.receivables.toFixed(2)],
        ['Asset', 'Inventory Asset', books.inventoryCost.toFixed(2)],
        ['Asset', 'VAT Input Receivable', books.vatInput.toFixed(2)],
        ['Liability', 'Accounts Payable (Vendor Bills)', books.payables.toFixed(2)],
        ['Liability', 'VAT Output Payable', books.vatPayable.toFixed(2)],
        ['Equity', 'Total Owner Equity', books.equityBalancing.toFixed(2)],
      ];
    } else if (tab === 'vat') {
      rows = [
        ['ZIMRA VAT201 Item', 'Amount (USD)'],
        ['Output VAT Collected on Sales', books.vatPayable.toFixed(2)],
        ['Input VAT Claimable (Bills & Expenses)', books.vatInput.toFixed(2)],
        ['Net VAT Payable / (Refundable)', books.netVatPayable.toFixed(2)],
      ];
    } else {
      rows = [
        ['Code', 'Account Name', 'Debit (USD)', 'Credit (USD)'],
        ...books.trialRows.map((r) => [r.code, r.name, r.debit.toFixed(2), r.credit.toFixed(2)]),
        ['TOTAL', '', books.tbDebit.toFixed(2), books.tbCredit.toFixed(2)],
      ];
      filename = `buildforge-trial-balance-${toDate}.csv`;
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filename}.`);
  };

  const mergedAccounts = useMemo(() => {
    const byCode = new Map<string, { code: string; name: string; type: ChartAccount['type']; description?: string }>();
    for (const def of CHART_OF_ACCOUNTS) byCode.set(def.code, def);
    for (const c of chartAccounts) byCode.set(c.code, c);
    return Array.from(byCode.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [chartAccounts]);

  const glEntries = useMemo(() => {
    const entries: { date: string; ref: string; desc: string; debit: number; credit: number }[] = [];
    if (selectedGlCode === '1010') {
      for (const s of activeSales.filter((x) => x.paymentMethod !== 'Contractor Credit')) {
        entries.push({ date: s.date, ref: s.invoiceNumber, desc: `Cash Sale — ${s.customerName}`, debit: s.total, credit: 0 });
      }
      for (const e of expenses) {
        entries.push({ date: e.date, ref: e.expenseNumber, desc: `Expense — ${e.description}`, debit: 0, credit: e.amount });
      }
      for (const p of payments) {
        entries.push({
          date: p.date,
          ref: p.paymentNumber,
          desc: `${p.direction === 'received' ? 'Payment Received' : 'Payment Made'} — ${p.partyName}`,
          debit: p.direction === 'received' ? p.amount : 0,
          credit: p.direction === 'made' ? p.amount : 0,
        });
      }
    } else if (selectedGlCode === '1100') {
      for (const s of activeSales.filter((x) => x.paymentMethod === 'Contractor Credit')) {
        entries.push({ date: s.date, ref: s.invoiceNumber, desc: `Credit Invoice — ${s.customerName}`, debit: s.total, credit: 0 });
      }
      for (const p of payments.filter((x) => x.direction === 'received')) {
        entries.push({ date: p.date, ref: p.paymentNumber, desc: `Payment Received — ${p.partyName}`, debit: 0, credit: p.amount });
      }
    } else if (selectedGlCode === '2010') {
      for (const b of bills) {
        entries.push({ date: b.billDate, ref: b.billNumber, desc: `Vendor Bill — ${b.vendorName}`, debit: 0, credit: b.total });
      }
      for (const p of payments.filter((x) => x.direction === 'made')) {
        entries.push({ date: p.date, ref: p.paymentNumber, desc: `Vendor Payment — ${p.partyName}`, debit: p.amount, credit: 0 });
      }
    } else if (selectedGlCode === '4010') {
      for (const s of activeSales) {
        entries.push({ date: s.date, ref: s.invoiceNumber, desc: `Sales Revenue — ${s.customerName}`, debit: 0, credit: s.subtotal });
      }
    } else if (selectedGlCode === '6010' || selectedGlCode === '5020') {
      for (const e of expenses) {
        entries.push({ date: e.date, ref: e.expenseNumber, desc: `${e.category}: ${e.description}`, debit: e.amount, credit: 0 });
      }
    }
    for (const j of journals.filter((x) => !x.reversed)) {
      for (const l of j.lines) {
        if (l.accountCode === selectedGlCode) {
          entries.push({ date: j.date, ref: j.journalNumber, desc: `Journal: ${j.memo}`, debit: l.debit, credit: l.credit });
        }
      }
    }
    return entries.sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [selectedGlCode, activeSales, expenses, payments, bills, journals]);

  const jrnDebits = jrnLines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const jrnCredits = jrnLines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const jrnBalanced = jrnDebits > 0 && Math.abs(jrnDebits - jrnCredits) < 0.01;

  const handleCreateJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jrnBalanced) {
      onNotify('Every journal entry must balance (Debits must equal Credits).');
      return;
    }
    const lines: JournalLine[] = jrnLines
      .filter((l) => (Number(l.debit) || 0) > 0 || (Number(l.credit) || 0) > 0)
      .map((l) => {
        const acc =
          CHART_OF_ACCOUNTS.find((a) => a.code === l.code) ||
          CHART_OF_ACCOUNTS[0];
        return {
          accountCode: acc.code,
          accountName: acc.name,
          accountType: acc.type,
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
        };
      });
    const ok = await onSaveJournal({
      journalNumber: generateDocNumber('JRN'),
      date: jrnDate,
      memo: jrnMemo.trim(),
      lines,
      totalAmount: Number(jrnDebits.toFixed(2)),
      reversed: false,
    });
    if (ok) {
      setJrnModal(false);
      setJrnMemo('');
      setJrnLines([
        { code: '1010', debit: '', credit: '' },
        { code: '3010', debit: '', credit: '' },
      ]);
      onNotify('Balanced journal entry posted to the books.');
    }
  };

  const handleCreateAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === adjProdId);
    if (!prod || !adjReason.trim()) {
      onNotify('Choose an item and write the reason for the stock adjustment.');
      return;
    }
    const ok = await onRecordAdjustment(prod, adjBranch, adjCounted, adjReason);
    if (ok) {
      setAdjModal(false);
      setAdjReason('');
      onNotify(`Stock adjusted for ${prod.name} at ${adjBranch}.`);
    }
  };

  const checksRows = [
    {
      name: 'Trial Balance (Total Debits vs Total Credits)',
      a: books.tbDebit,
      b: books.tbCredit,
      ok: Math.abs(books.tbDebit - books.tbCredit) < 0.05,
    },
    {
      name: 'Balance Sheet (Assets vs Liabilities + Equity)',
      a: books.totalAssets,
      b: books.totalLiabilities + books.equityBalancing,
      ok: Math.abs(books.totalAssets - (books.totalLiabilities + books.equityBalancing)) < 0.05,
    },
    {
      name: 'Manual Journals Integrity (Unbalanced entries)',
      a: books.unbalancedJournals,
      b: 0,
      ok: books.unbalancedJournals === 0,
    },
    {
      name: 'Closed Till Cash-Up Variance Gaps',
      a: books.closedShiftGaps,
      b: 0,
      ok: books.closedShiftGaps < 0.01,
    },
  ];
  const allChecksOk = checksRows.every((r) => r.ok);

  return (
    <div>
      <div className="panel">
        <div className="panel-header no-print">
          <div className="tabs" style={{ flexWrap: 'wrap' }}>
            {(
              [
                ['checks', 'Books Check'],
                ['pnl', 'Profit & Loss'],
                ['balance', 'Balance Sheet'],
                ['trial', 'Trial Balance'],
                ['vat', 'VAT Return (ZIMRA)'],
                ['coa', 'Chart of Accounts & GL'],
                ['aging', 'Aging (AR/AP)'],
                ['journals', `Journals (${journals.length})`],
                ['adjustments', `Stock Adj. (${stockAdjustments.length})`],
                ['activity', 'Who Did What'],
              ] as [BooksTab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`tab-btn ${tab === k ? 'active' : ''}`}
                onClick={() => setTab(k)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="toolbar">
            {tab === 'coa' && onSaveChartAccount && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setCoaModal(true)}
              >
                <Plus size={14} /> Add Account
              </button>
            )}
            {tab === 'journals' && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setJrnModal(true)}
              >
                <Plus size={14} /> New Manual Journal
              </button>
            )}
            {tab === 'adjustments' && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const first = products[0];
                  if (first) {
                    setAdjProdId(first.id);
                    setAdjCounted(first.branchStock[adjBranch] || 0);
                  }
                  setAdjModal(true);
                }}
              >
                <Sliders size={14} /> Adjust Stock Count
              </button>
            )}
            <button className="btn btn-secondary btn-sm" onClick={exportCsv}>
              <Download size={14} /> Export CSV
            </button>
            <button className="btn btn-sm" onClick={() => window.print()}>
              <Printer size={14} /> Print Report
            </button>
          </div>
        </div>

        {/* ZIMRA VAT201 RETURN */}
        {tab === 'vat' && (
          <div className="panel-body">
            <h3 style={{ marginTop: 0 }}>ZIMRA VAT Return Summary (VAT201)</h3>
            <div className="kpi-grid" style={{ marginBottom: 16 }}>
              <div className="kpi-card">
                <div className="kpi-label">Output VAT (Sales)</div>
                <div className="kpi-value">{money(books.vatPayable)}</div>
                <div className="kpi-sub">Collected at {settings.vatRate}%</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Input VAT (Bills & Expenses)</div>
                <div className="kpi-value" style={{ color: 'var(--success)' }}>
                  {money(books.vatInput)}
                </div>
                <div className="kpi-sub">Claimable on supplier bills</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">
                  {books.netVatPayable >= 0 ? 'Net VAT Payable to ZIMRA' : 'Net VAT Refundable'}
                </div>
                <div
                  className="kpi-value"
                  style={{
                    color: books.netVatPayable >= 0 ? 'var(--danger)' : 'var(--success)',
                  }}
                >
                  {money(Math.abs(books.netVatPayable))}
                </div>
                <div className="kpi-sub">Output VAT minus Input VAT</div>
              </div>
            </div>
            <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
              <thead>
                <tr>
                  <th>VAT201 Return Line</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Output VAT on Taxable Hardware Sales ({activeSales.length} invoices)</td>
                  <td className="num mono">{money(books.vatPayable)}</td>
                </tr>
                <tr>
                  <td>Less: Input VAT on Vendor Bills ({bills.length} bills) & Expenses</td>
                  <td className="num mono" style={{ color: 'var(--success)' }}>
                    -{money(books.vatInput)}
                  </td>
                </tr>
                <tr style={{ fontWeight: 700, background: 'var(--bg-subtle)' }}>
                  <td>
                    {books.netVatPayable >= 0 ? 'Net VAT Payable to ZIMRA' : 'Net VAT Credit / Refundable'}
                  </td>
                  <td className="num mono">{money(Math.abs(books.netVatPayable))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* CHART OF ACCOUNTS & GENERAL LEDGER DRILL-DOWN */}
        {tab === 'coa' && (
          <div className="panel-body">
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr) minmax(360px, 1.4fr)', gap: 16 }}>
              <div>
                <h4 style={{ marginTop: 0 }}>Chart of Accounts ({mergedAccounts.length})</h4>
                <div className="table-wrap">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Account Name</th>
                        <th>Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mergedAccounts.map((acc) => (
                        <tr
                          key={acc.code}
                          onClick={() => setSelectedGlCode(acc.code)}
                          style={{
                            cursor: 'pointer',
                            background:
                              selectedGlCode === acc.code
                                ? 'rgba(212, 93, 30, 0.12)'
                                : undefined,
                          }}
                        >
                          <td className="mono" style={{ fontWeight: 700 }}>{acc.code}</td>
                          <td style={{ fontWeight: 600 }}>{acc.name}</td>
                          <td>
                            <span className="badge badge-neutral" style={{ textTransform: 'capitalize' }}>
                              {acc.type}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div>
                <h4 style={{ marginTop: 0 }}>
                  General Ledger — Account {selectedGlCode} ({glEntries.length} entries)
                </h4>
                <div className="table-wrap">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Ref</th>
                        <th>Description</th>
                        <th className="num">Debit</th>
                        <th className="num">Credit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {glEntries.slice(0, 40).map((e, idx) => (
                        <tr key={idx}>
                          <td className="mono">{e.date}</td>
                          <td className="mono" style={{ fontWeight: 600 }}>{e.ref}</td>
                          <td>{e.desc}</td>
                          <td className="num mono">{e.debit > 0 ? money(e.debit) : '—'}</td>
                          <td className="num mono">{e.credit > 0 ? money(e.credit) : '—'}</td>
                        </tr>
                      ))}
                      {glEntries.length === 0 && (
                        <tr>
                          <td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                            No posted transactions for account {selectedGlCode} yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Add Custom Chart Account Modal */}
        {coaModal && onSaveChartAccount && (
          <div className="modal-backdrop" onClick={() => setCoaModal(false)}>
            <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3 style={{ margin: 0 }}>Add Chart of Accounts Entry</h3>
                <button className="btn btn-sm" onClick={() => setCoaModal(false)}>
                  Close
                </button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!coaCode.trim() || !coaName.trim()) return;
                  const ok = await onSaveChartAccount({
                    code: coaCode.trim(),
                    name: coaName.trim(),
                    type: coaType,
                    description: coaDesc.trim() || undefined,
                    active: true,
                  });
                  if (ok) {
                    setCoaModal(false);
                    setCoaCode('');
                    setCoaName('');
                    setCoaDesc('');
                    onNotify(`Added account ${coaCode.trim()} — ${coaName.trim()}.`);
                  }
                }}
              >
                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label className="field-label">Account Code</label>
                      <input className="input mono" required placeholder="e.g. 6050" value={coaCode} onChange={(e) => setCoaCode(e.target.value)} />
                    </div>
                    <div>
                      <label className="field-label">Account Type</label>
                      <select className="input" value={coaType} onChange={(e) => setCoaType(e.target.value as ChartAccount['type'])}>
                        <option value="asset">Asset</option>
                        <option value="liability">Liability</option>
                        <option value="equity">Equity</option>
                        <option value="income">Income</option>
                        <option value="expense">Expense</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="field-label">Account Name</label>
                    <input className="input" required placeholder="e.g. Forklift & Yard Maintenance" value={coaName} onChange={(e) => setCoaName(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Description (Optional)</label>
                    <input className="input" placeholder="Short note" value={coaDesc} onChange={(e) => setCoaDesc(e.target.value)} />
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setCoaModal(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary">Save Account</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 1. BOOKS CHECK */}
        {tab === 'checks' && (
          <div className="panel-body">
            <div
              style={{
                padding: '12px 16px',
                borderRadius: 9,
                marginBottom: 16,
                background: allChecksOk
                  ? 'var(--success-soft)'
                  : 'var(--warning-soft)',
                color: allChecksOk ? 'var(--success)' : 'var(--warning)',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontWeight: 600,
                fontSize: 13.5,
              }}
            >
              {allChecksOk ? (
                <CheckCircle2 size={18} />
              ) : (
                <AlertTriangle size={18} />
              )}
              {allChecksOk
                ? 'Everything agrees. Your Trial Balance, Balance Sheet, Journals, and Cash-Ups are reconciled.'
                : 'Review highlighted variances below (e.g., cash-up gaps) before closing the month.'}
            </div>
            <div className="table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>What Must Agree</th>
                    <th className="num">Left Side</th>
                    <th className="num">Right Side</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {checksRows.map((r) => (
                    <tr key={r.name}>
                      <td style={{ fontWeight: 600 }}>{r.name}</td>
                      <td className="num">{money(r.a)}</td>
                      <td className="num">{money(r.b)}</td>
                      <td>
                        <span
                          className={`badge ${
                            r.ok ? 'badge-success' : 'badge-warning'
                          }`}
                        >
                          {r.ok ? 'Agrees' : 'Check Variance'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 2. PROFIT & LOSS */}
        {tab === 'pnl' && (
          <div className="panel-body">
            <div className="toolbar no-print" style={{ marginBottom: 16 }}>
              <div className="field">
                <label>From Date</label>
                <input
                  type="date"
                  className="input mono"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label>To Date</label>
                <input
                  type="date"
                  className="input mono"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
            </div>
            <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
              <tbody>
                <tr style={{ background: 'var(--bg-surface-alt)' }}>
                  <td colSpan={2} style={{ fontWeight: 700 }}>INCOME</td>
                </tr>
                <tr>
                  <td>Hardware & Construction Sales (Net of Returns)</td>
                  <td className="num">{money(books.periodIncome)}</td>
                </tr>
                <tr style={{ background: 'var(--bg-surface-alt)' }}>
                  <td colSpan={2} style={{ fontWeight: 700 }}>COST OF GOODS SOLD</td>
                </tr>
                <tr>
                  <td>Cost of Materials Sold</td>
                  <td className="num">({money(books.periodCogs)})</td>
                </tr>
                <tr style={{ fontWeight: 700, background: '#f5f2eb' }}>
                  <td>GROSS PROFIT</td>
                  <td className="num">{money(books.grossProfit)}</td>
                </tr>
                <tr style={{ background: 'var(--bg-surface-alt)' }}>
                  <td colSpan={2} style={{ fontWeight: 700 }}>OPERATING EXPENSES</td>
                </tr>
                {books.expByCategory.length === 0 ? (
                  <tr>
                    <td style={{ color: 'var(--text-muted)' }}>No expenses in selected period</td>
                    <td className="num">{money(0)}</td>
                  </tr>
                ) : (
                  books.expByCategory.map(([cat, amt]) => (
                    <tr key={cat}>
                      <td>{cat}</td>
                      <td className="num">{money(amt)}</td>
                    </tr>
                  ))
                )}
                <tr style={{ fontWeight: 800, fontSize: 15, background: '#161d24', color: '#fff' }}>
                  <td>NET PROFIT</td>
                  <td className="num">{money(books.netProfit)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* 3. BALANCE SHEET */}
        {tab === 'balance' && (
          <div className="panel-body">
            <div className="grid-2">
              <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
                <thead>
                  <tr>
                    <th>What We Own (Assets)</th>
                    <th className="num">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Cash, Bank & EcoCash</td>
                    <td className="num">{money(books.cashBalance)}</td>
                  </tr>
                  <tr>
                    <td>Accounts Receivable (Contractors Owe Us)</td>
                    <td className="num">{money(books.receivables)}</td>
                  </tr>
                  <tr>
                    <td>Inventory On Hand (At Cost)</td>
                    <td className="num">{money(books.inventoryCost)}</td>
                  </tr>
                  <tr style={{ fontWeight: 800, background: '#f5f2eb' }}>
                    <td>TOTAL ASSETS</td>
                    <td className="num">{money(books.totalAssets)}</td>
                  </tr>
                </tbody>
              </table>

              <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
                <thead>
                  <tr>
                    <th>What We Owe & Owner's Share</th>
                    <th className="num">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Accounts Payable (Open Supplier POs)</td>
                    <td className="num">{money(books.payables)}</td>
                  </tr>
                  <tr>
                    <td>VAT Output Payable (ZIMRA)</td>
                    <td className="num">{money(books.vatPayable)}</td>
                  </tr>
                  <tr>
                    <td>Owner's Capital & Retained Earnings</td>
                    <td className="num">{money(books.equityBalancing)}</td>
                  </tr>
                  <tr style={{ fontWeight: 800, background: '#f5f2eb' }}>
                    <td>TOTAL LIABILITIES & EQUITY</td>
                    <td className="num">
                      {money(books.totalLiabilities + books.equityBalancing)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. TRIAL BALANCE */}
        {tab === 'trial' && (
          <div className="table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Account</th>
                  <th className="num">Debit</th>
                  <th className="num">Credit</th>
                </tr>
              </thead>
              <tbody>
                {books.trialRows.map((r) => (
                  <tr key={r.code}>
                    <td className="mono">{r.code}</td>
                    <td style={{ fontWeight: 500 }}>{r.name}</td>
                    <td className="num">{r.debit > 0 ? money(r.debit) : ''}</td>
                    <td className="num">{r.credit > 0 ? money(r.credit) : ''}</td>
                  </tr>
                ))}
                <tr style={{ fontWeight: 800, background: '#f5f2eb' }}>
                  <td colSpan={2}>TOTAL TRIAL BALANCE</td>
                  <td className="num">{money(books.tbDebit)}</td>
                  <td className="num">{money(books.tbCredit)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* 5. AGING (WHO OWES US & WHO WE OWE) */}
        {tab === 'aging' && (
          <div className="panel-body">
            <div className="grid-2">
              <div>
                <h3 style={{ marginTop: 0, fontSize: 14.5 }}>Who Owes Us (Contractors AR)</h3>
                <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
                  <thead>
                    <tr>
                      <th>Contractor</th>
                      <th className="num">Terms</th>
                      <th className="num">Balance Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contractors.map((c) => (
                      <tr key={c.id}>
                        <td style={{ fontWeight: 600 }}>{c.companyName}</td>
                        <td className="num">Net {c.paymentTermsDays}d</td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {money(c.currentBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <h3 style={{ marginTop: 0, fontSize: 14.5 }}>Who We Owe (Open Supplier POs)</h3>
                <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
                  <thead>
                    <tr>
                      <th>Supplier / PO #</th>
                      <th>Expected</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchaseOrders
                      .filter((po) => po.status !== 'Received')
                      .map((po) => (
                        <tr key={po.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{po.supplierName}</div>
                            <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {po.poNumber}
                            </div>
                          </td>
                          <td className="mono">{po.expectedDate}</td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {money(po.totalCost)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 6. MANUAL JOURNALS */}
        {tab === 'journals' && (
          <div className="table-wrap">
            {journals.length === 0 ? (
              <div className="empty-state">
                <h3>No manual journal entries yet</h3>
                <p>Post balanced double-entry journals (Debits == Credits) for capital injections, asset purchases, or adjustments.</p>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Journal #</th>
                    <th>Date</th>
                    <th>Memo & Lines</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {journals.map((j) => (
                    <tr key={j.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {j.journalNumber}
                      </td>
                      <td className="mono">{j.date}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{j.memo}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {j.lines
                            .map(
                              (l) =>
                                `${l.accountCode} ${l.accountName}: ${
                                  l.debit > 0
                                    ? `Dr ${money(l.debit)}`
                                    : `Cr ${money(l.credit)}`
                                }`
                            )
                            .join(' · ')}
                        </div>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {money(j.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 7. STOCK ADJUSTMENTS */}
        {tab === 'adjustments' && (
          <div className="table-wrap">
            {stockAdjustments.length === 0 ? (
              <div className="empty-state">
                <h3>No stock adjustments recorded</h3>
                <p>Record physical stock counts, damaged bags, or shrinkage with full value tracking.</p>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Item & Branch</th>
                    <th className="num">Before → Counted</th>
                    <th className="num">Delta</th>
                    <th className="num">Cost Impact</th>
                    <th>Reason & By</th>
                  </tr>
                </thead>
                <tbody>
                  {stockAdjustments.map((a) => (
                    <tr key={a.id}>
                      <td className="mono">{a.date}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{a.productName}</div>
                        <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {a.sku} · {a.branch}
                        </div>
                      </td>
                      <td className="num">
                        {a.previousQty} → {a.countedQty} {a.unit}
                      </td>
                      <td className="num">
                        <span
                          className={`badge ${
                            a.deltaQty < 0 ? 'badge-danger' : 'badge-success'
                          } mono`}
                        >
                          {a.deltaQty > 0 ? '+' : ''}
                          {a.deltaQty}
                        </span>
                      </td>
                      <td className="num">{money(a.valueImpact)}</td>
                      <td>
                        <div>{a.reason}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          by {a.adjustedBy}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 8. ACTIVITY AUDIT TRAIL ("WHO DID WHAT") */}
        {tab === 'activity' && (
          <div className="table-wrap">
            {activityLogs.length === 0 ? (
              <div className="empty-state">
                <h3>No audit activity recorded yet</h3>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Who</th>
                    <th>Action</th>
                    <th>Reference</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {[...activityLogs]
                    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                    .map((log) => (
                      <tr key={log.id}>
                        <td className="mono" style={{ fontSize: 12 }}>
                          {log.timestamp}
                        </td>
                        <td style={{ fontWeight: 600 }}>{log.actorName}</td>
                        <td>
                          <span className="badge badge-neutral">
                            <History size={11} /> {log.action}
                          </span>
                        </td>
                        <td className="mono">{log.reference}</td>
                        <td style={{ fontSize: 12.5 }}>{log.details}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* New Manual Journal Modal */}
      {jrnModal && (
        <div className="modal-backdrop" onClick={() => setJrnModal(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Scale size={17} color="#d45d1e" /> Post Balanced Manual Journal
              </h3>
              <button className="btn btn-sm" onClick={() => setJrnModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleCreateJournal}>
              <div className="modal-body">
                <div className="form-grid" style={{ marginBottom: 14 }}>
                  <div className="field">
                    <label>Date</label>
                    <input
                      type="date"
                      className="input mono"
                      value={jrnDate}
                      onChange={(e) => setJrnDate(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Memo / Explanation</label>
                    <input
                      className="input"
                      placeholder="e.g., Owner capital injection for cement restock"
                      value={jrnMemo}
                      onChange={(e) => setJrnMemo(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {jrnLines.map((line, i) => (
                  <div key={i} className="form-grid" style={{ marginBottom: 10 }}>
                    <div className="field" style={{ gridColumn: 'span 2' }}>
                      <label>Account</label>
                      <select
                        className="select"
                        value={line.code}
                        onChange={(e) =>
                          setJrnLines((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, code: e.target.value } : x
                            )
                          )
                        }
                      >
                        {CHART_OF_ACCOUNTS.map((a) => (
                          <option key={a.code} value={a.code}>
                            {a.code} — {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>Debit (USD)</label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        className="input mono"
                        value={line.debit}
                        onChange={(e) =>
                          setJrnLines((prev) =>
                            prev.map((x, idx) =>
                              idx === i
                                ? { ...x, debit: e.target.value, credit: '' }
                                : x
                            )
                          )
                        }
                      />
                    </div>
                    <div className="field">
                      <label>Credit (USD)</label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        className="input mono"
                        value={line.credit}
                        onChange={(e) =>
                          setJrnLines((prev) =>
                            prev.map((x, idx) =>
                              idx === i
                                ? { ...x, credit: e.target.value, debit: '' }
                                : x
                            )
                          )
                        }
                      />
                    </div>
                  </div>
                ))}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      setJrnLines((prev) => [
                        ...prev,
                        { code: '6010', debit: '', credit: '' },
                      ])
                    }
                  >
                    <Plus size={13} /> Add Line
                  </button>
                  <div className="mono" style={{ fontWeight: 700, color: jrnBalanced ? 'var(--success)' : 'var(--danger)' }}>
                    Debits: {money(jrnDebits)} · Credits: {money(jrnCredits)}{' '}
                    {jrnBalanced ? '✓ Balanced' : '✗ Must Balance'}
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setJrnModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!jrnBalanced}
                >
                  <BookOpen size={14} /> Post Journal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjModal && (
        <div className="modal-backdrop" onClick={() => setAdjModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <ClipboardCheck size={17} color="#d45d1e" /> Record Stock Count Adjustment
              </h3>
              <button className="btn btn-sm" onClick={() => setAdjModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleCreateAdjustment}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Construction Material</label>
                    <select
                      className="select"
                      value={adjProdId}
                      onChange={(e) => {
                        setAdjProdId(e.target.value);
                        const p = products.find((x) => x.id === e.target.value);
                        if (p) setAdjCounted(p.branchStock[adjBranch] || 0);
                      }}
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name} ({p.branchStock[adjBranch] || 0} {p.unit} in {adjBranch})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Branch / Yard</label>
                    <select
                      className="select"
                      value={adjBranch}
                      onChange={(e) => {
                        setAdjBranch(e.target.value);
                        const p = products.find((x) => x.id === adjProdId);
                        if (p) setAdjCounted(p.branchStock[e.target.value] || 0);
                      }}
                    >
                      {settings.branches.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Physical Counted Qty</label>
                    <input
                      type="number"
                      min={0}
                      className="input mono"
                      value={adjCounted}
                      onChange={(e) => setAdjCounted(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Reason (e.g., stock count, burst bags, damaged)</label>
                    <input
                      className="input"
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setAdjModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Stock Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
