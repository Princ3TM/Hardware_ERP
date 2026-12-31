import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Play,
  Plus,
  Printer,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  CurrencyCode,
  Employee,
  PayRun,
  PayRunLine,
  ShopSettings,
} from '../types';
import { formatMoney } from '../utils/format';

interface PayrollViewProps {
  initialTab?: 'employees' | 'runs';
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  employees: Employee[];
  payRuns: PayRun[];
  onSaveEmployee: (
    emp: Omit<Employee, 'ownerId' | 'orgId' | 'id'>,
    existingId?: string
  ) => Promise<boolean>;
  onDeleteEmployee: (id: string) => Promise<boolean>;
  onRunPayroll: (
    payRun: Omit<PayRun, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

export const PayrollView: React.FC<PayrollViewProps> = ({
  initialTab = 'employees',
  settings,
  displayCurrency,
  employees,
  payRuns,
  onSaveEmployee,
  onDeleteEmployee,
  onRunPayroll,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [tab, setTab] = useState<'employees' | 'runs'>(initialTab);
  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Employee modal
  const [empModal, setEmpModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [employeeCode, setEmployeeCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [position, setPosition] = useState('');
  const [branch, setBranch] = useState(settings.branches[0] || 'Main Yard');
  const [phone, setPhone] = useState('');
  const [payFrequency, setPayFrequency] = useState<'Monthly' | 'Bi-Weekly'>(
    'Monthly'
  );
  const [basicSalary, setBasicSalary] = useState(400);
  const [allowances, setAllowances] = useState(50);
  const [deductions, setDeductions] = useState(30);
  const [active, setActive] = useState(true);

  // Pay Run modal
  const [runModal, setRunModal] = useState(false);
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [paidFrom, setPaidFrom] = useState('Bank Transfer');
  const [posting, setPosting] = useState(false);

  // Payslip print modal
  const [payslip, setPayslip] = useState<{
    run: PayRun;
    line: PayRunLine;
  } | null>(null);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.active),
    [employees]
  );

  const calcZwStatutory = (e: Employee) => {
    const gross = e.basicSalary + e.allowances;
    const nssa =
      e.nssa ?? Number((Math.min(gross, 700) * 0.045).toFixed(2));
    const taxable = Math.max(0, gross - nssa);
    const autoPaye =
      taxable <= 100
        ? 0
        : taxable <= 300
        ? (taxable - 100) * 0.2
        : taxable <= 1000
        ? 40 + (taxable - 300) * 0.25
        : 215 + (taxable - 1000) * 0.3;
    const paye = e.paye ?? Number(autoPaye.toFixed(2));
    const aidsLevy = e.aidsLevy ?? Number((paye * 0.03).toFixed(2));
    const zimdef = e.zimdef ?? Number((gross * 0.01).toFixed(2));
    const totalDed =
      e.deductions > 0 ? e.deductions : Number((paye + aidsLevy + nssa).toFixed(2));
    return { gross, paye, aidsLevy, nssa, zimdef, totalDed };
  };

  const monthlyTotals = useMemo(() => {
    let gross = 0;
    let ded = 0;
    let paye = 0;
    let aidsLevy = 0;
    let nssa = 0;
    let zimdef = 0;
    for (const e of activeEmployees) {
      const s = calcZwStatutory(e);
      gross += s.gross;
      ded += s.totalDed;
      paye += s.paye;
      aidsLevy += s.aidsLevy;
      nssa += s.nssa;
      zimdef += s.zimdef;
    }
    return {
      gross,
      ded,
      paye,
      aidsLevy,
      nssa,
      zimdef,
      net: Math.max(0, gross - ded),
    };
  }, [activeEmployees]);

  const openNewEmployee = () => {
    setEditingId(null);
    setEmployeeCode(`EMP-${String(employees.length + 1).padStart(3, '0')}`);
    setFullName('');
    setPosition('');
    setBranch(settings.branches[0] || 'Main Yard');
    setPhone('');
    setPayFrequency('Monthly');
    setBasicSalary(400);
    setAllowances(50);
    setDeductions(30);
    setActive(true);
    setEmpModal(true);
  };

  const openEditEmployee = (e: Employee) => {
    setEditingId(e.id);
    setEmployeeCode(e.employeeCode);
    setFullName(e.fullName);
    setPosition(e.position);
    setBranch(e.branch);
    setPhone(e.phone || '');
    setPayFrequency(e.payFrequency);
    setBasicSalary(e.basicSalary);
    setAllowances(e.allowances);
    setDeductions(e.deductions);
    setActive(e.active);
    setEmpModal(true);
  };

  const handleSaveEmp = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const ok = await onSaveEmployee(
      {
        employeeCode: employeeCode.trim().toUpperCase(),
        fullName: fullName.trim(),
        position: position.trim(),
        branch,
        phone: phone.trim() || undefined,
        payFrequency,
        basicSalary: Number(basicSalary) || 0,
        allowances: Number(allowances) || 0,
        deductions: Number(deductions) || 0,
        active,
      },
      editingId || undefined
    );
    if (ok) {
      setEmpModal(false);
      onNotify(editingId ? `Updated ${fullName}.` : `Added ${fullName} to payroll.`);
    }
  };

  const handlePostPayRun = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (activeEmployees.length === 0) {
      onNotify('Add at least one active employee before posting a pay run.');
      return;
    }
    setPosting(true);
    try {
      const lines: PayRunLine[] = activeEmployees.map((e) => {
        const s = calcZwStatutory(e);
        return {
          employeeId: e.id,
          employeeCode: e.employeeCode,
          fullName: e.fullName,
          position: e.position,
          branch: e.branch,
          basicSalary: e.basicSalary,
          allowances: e.allowances,
          deductions: s.totalDed,
          paye: s.paye,
          aidsLevy: s.aidsLevy,
          nssa: s.nssa,
          zimdef: s.zimdef,
          netPay: Math.max(0, Number((s.gross - s.totalDed).toFixed(2))),
        };
      });
      const runNumber = `PR-${period}`;
      const ok = await onRunPayroll({
        runNumber,
        period,
        payDate,
        paidFrom,
        lines,
        grossTotal: Number(monthlyTotals.gross.toFixed(2)),
        deductionsTotal: Number(monthlyTotals.ded.toFixed(2)),
        payeTotal: Number(monthlyTotals.paye.toFixed(2)),
        aidsLevyTotal: Number(monthlyTotals.aidsLevy.toFixed(2)),
        nssaTotal: Number(monthlyTotals.nssa.toFixed(2)),
        zimdefTotal: Number(monthlyTotals.zimdef.toFixed(2)),
        netTotal: Number(monthlyTotals.net.toFixed(2)),
        status: 'Posted',
      });
      if (ok) {
        setRunModal(false);
        setTab('runs');
        onNotify(`Posted ${runNumber} and recorded Salaries & Wages expense.`);
      }
    } finally {
      setPosting(false);
    }
  };

  return (
    <div>
      {/* Payroll KPI Summary */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Active Staff</div>
          <div className="kpi-value">{activeEmployees.length}</div>
          <div className="kpi-sub">{employees.length} total on roster</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Monthly Gross Payroll</div>
          <div className="kpi-value">{money(monthlyTotals.gross)}</div>
          <div className="kpi-sub">Basic salaries + allowances</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Statutory Deductions</div>
          <div className="kpi-value">{money(monthlyTotals.ded)}</div>
          <div className="kpi-sub">PAYE + 3% AIDS Levy + NSSA</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Net Payable</div>
          <div className="kpi-value" style={{ color: 'var(--accent)' }}>
            {money(monthlyTotals.net)}
          </div>
          <div className="kpi-sub">{payRuns.length} posted pay runs</div>
        </div>
      </div>

      {/* Zimbabwe Statutory Remittance Breakdown */}
      <div
        className="panel"
        style={{
          marginBottom: 14,
          padding: '12px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 18,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 13 }}>
          ZIMRA / NSSA / ZIMDEF Monthly Statutory Remittances:
        </div>
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 12.5 }}>
          <span>PAYE: <strong className="mono">{money(monthlyTotals.paye)}</strong></span>
          <span>AIDS Levy (3%): <strong className="mono">{money(monthlyTotals.aidsLevy)}</strong></span>
          <span>NSSA (4.5% Emp): <strong className="mono">{money(monthlyTotals.nssa)}</strong></span>
          <span>ZIMDEF (1% Employer): <strong className="mono">{money(monthlyTotals.zimdef)}</strong></span>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div className="tabs">
            <button
              className={`tab-btn ${tab === 'employees' ? 'active' : ''}`}
              onClick={() => setTab('employees')}
            >
              Employees ({employees.length})
            </button>
            <button
              className={`tab-btn ${tab === 'runs' ? 'active' : ''}`}
              onClick={() => setTab('runs')}
            >
              Pay Runs & Payslips ({payRuns.length})
            </button>
          </div>
          <div className="toolbar">
            <button className="btn btn-sm" onClick={openNewEmployee}>
              <Plus size={14} /> Add Employee
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => setRunModal(true)}
            >
              <Play size={14} /> Run Payroll
            </button>
          </div>
        </div>

        {tab === 'employees' ? (
          <div className="table-wrap">
            {employees.length === 0 ? (
              <div className="empty-state">
                <h3>No employees on payroll</h3>
                <button className="btn btn-primary" onClick={openNewEmployee}>
                  <Plus size={14} /> Add Employee
                </button>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Employee</th>
                    <th>Branch</th>
                    <th>Cycle</th>
                    <th className="num">Basic</th>
                    <th className="num">Allowances</th>
                    <th className="num">Deductions</th>
                    <th className="num">Net Pay</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((e) => {
                    const net = Math.max(0, e.basicSalary + e.allowances - e.deductions);
                    return (
                      <tr key={e.id}>
                        <td className="mono">{e.employeeCode}</td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{e.fullName}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {e.position}
                          </div>
                        </td>
                        <td>{e.branch}</td>
                        <td>{e.payFrequency}</td>
                        <td className="num">{money(e.basicSalary)}</td>
                        <td className="num">{money(e.allowances)}</td>
                        <td className="num">{money(e.deductions)}</td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {money(net)}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              e.active ? 'badge-success' : 'badge-neutral'
                            }`}
                          >
                            {e.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 5 }}>
                            <button
                              className="btn btn-sm"
                              onClick={() => openEditEmployee(e)}
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              className="btn btn-sm btn-danger-ghost"
                              onClick={() => onDeleteEmployee(e.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="panel-body">
            {payRuns.length === 0 ? (
              <div className="empty-state">
                <h3>No pay runs posted yet</h3>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {[...payRuns]
                  .sort((a, b) => b.payDate.localeCompare(a.payDate))
                  .map((pr) => (
                    <div
                      key={pr.id}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          background: 'var(--bg-surface-alt)',
                          padding: '12px 16px',
                          borderBottom: '1px solid var(--border)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 10,
                        }}
                      >
                        <div>
                          <strong className="mono">{pr.runNumber}</strong> · Period{' '}
                          <strong>{pr.period}</strong> · Paid {pr.payDate} ({pr.paidFrom})
                        </div>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                          <span className="mono" style={{ fontSize: 13 }}>
                            Gross: <strong>{money(pr.grossTotal)}</strong> · Net:{' '}
                            <strong style={{ color: 'var(--accent)' }}>
                              {money(pr.netTotal)}
                            </strong>
                          </span>
                          <span className="badge badge-success">
                            <CheckCircle2 size={12} /> {pr.status}
                          </span>
                        </div>
                      </div>
                      <div className="table-wrap">
                        <table className="erp-table">
                          <thead>
                            <tr>
                              <th>Employee</th>
                              <th>Branch</th>
                              <th className="num">Basic</th>
                              <th className="num">Allowances</th>
                              <th className="num">Deductions</th>
                              <th className="num">Net Pay</th>
                              <th style={{ textAlign: 'right' }}>Payslip</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pr.lines.map((line) => (
                              <tr key={line.employeeId}>
                                <td>
                                  <div style={{ fontWeight: 600 }}>{line.fullName}</div>
                                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                    {line.employeeCode} · {line.position}
                                  </div>
                                </td>
                                <td>{line.branch}</td>
                                <td className="num">{money(line.basicSalary)}</td>
                                <td className="num">{money(line.allowances)}</td>
                                <td className="num">{money(line.deductions)}</td>
                                <td className="num" style={{ fontWeight: 700 }}>
                                  {money(line.netPay)}
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <button
                                    className="btn btn-sm"
                                    onClick={() => setPayslip({ run: pr, line })}
                                  >
                                    <Printer size={13} /> Payslip
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Employee Modal */}
      {empModal && (
        <div className="modal-backdrop" onClick={() => setEmpModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={17} color="#d45d1e" />
                {editingId ? 'Edit Employee' : 'Add Employee'}
              </h3>
              <button className="btn btn-sm" onClick={() => setEmpModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleSaveEmp}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field">
                    <label>Employee Code</label>
                    <input
                      className="input mono"
                      value={employeeCode}
                      onChange={(e) => setEmployeeCode(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Full Name</label>
                    <input
                      className="input"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Position / Job Title</label>
                    <input
                      className="input"
                      placeholder="e.g., Teller / Driver"
                      value={position}
                      onChange={(e) => setPosition(e.target.value)}
                      required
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
                  <div className="field">
                    <label>Pay Cycle</label>
                    <select
                      className="select"
                      value={payFrequency}
                      onChange={(e) =>
                        setPayFrequency(e.target.value as 'Monthly' | 'Bi-Weekly')
                      }
                    >
                      <option value="Monthly">Monthly</option>
                      <option value="Bi-Weekly">Bi-Weekly</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Basic Salary (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className="input mono"
                      value={basicSalary}
                      onChange={(e) => setBasicSalary(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Allowances (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className="input mono"
                      value={allowances}
                      onChange={(e) => setAllowances(Number(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label>Deductions — NSSA/PAYE (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className="input mono"
                      value={deductions}
                      onChange={(e) => setDeductions(Number(e.target.value))}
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
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 14, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                  />
                  Active on Payroll
                </label>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setEmpModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Employee
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Run Payroll Modal */}
      {runModal && (
        <div className="modal-backdrop" onClick={() => setRunModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Post Monthly Payroll Run</h3>
              <button className="btn btn-sm" onClick={() => setRunModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handlePostPayRun}>
              <div className="modal-body">
                <div className="form-grid" style={{ marginBottom: 14 }}>
                  <div className="field">
                    <label>Pay Period (YYYY-MM)</label>
                    <input
                      type="month"
                      className="input mono"
                      value={period}
                      onChange={(e) => setPeriod(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Payment Date</label>
                    <input
                      type="date"
                      className="input mono"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Disburse From Account</label>
                    <select
                      className="select"
                      value={paidFrom}
                      onChange={(e) => setPaidFrom(e.target.value)}
                    >
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cash (USD)">Cash (USD)</option>
                      <option value="EcoCash / Mobile">EcoCash / Mobile</option>
                    </select>
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--bg-surface-alt)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    fontSize: 13.5,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Active Employees</span>
                    <strong className="mono">{activeEmployees.length}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Gross Salaries & Allowances</span>
                    <strong className="mono">{money(monthlyTotals.gross)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Total Deductions</span>
                    <strong className="mono">({money(monthlyTotals.ded)})</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                    <span>Net Disbursement</span>
                    <span className="mono" style={{ color: 'var(--accent)' }}>
                      {money(monthlyTotals.net)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setRunModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={posting || activeEmployees.length === 0}
                >
                  {posting ? 'Posting...' : 'Post Pay Run & Record Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Payslip Modal */}
      {payslip && (
        <div className="modal-backdrop" onClick={() => setPayslip(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header no-print">
              <h3 style={{ margin: 0 }}>
                Payslip — {payslip.line.fullName} ({payslip.run.period})
              </h3>
              <button className="btn btn-sm" onClick={() => setPayslip(null)}>
                Close
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #161d24', paddingBottom: 12, marginBottom: 14 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17 }}>{settings.shopName}</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {settings.address}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--accent)' }}>
                    Payslip
                  </div>
                  <div className="mono" style={{ fontWeight: 700 }}>
                    {payslip.run.runNumber}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Pay Date: {payslip.run.payDate}
                  </div>
                </div>
              </div>

              <div className="grid-2" style={{ marginBottom: 14, fontSize: 13 }}>
                <div>
                  <strong>Employee:</strong> {payslip.line.fullName} ({payslip.line.employeeCode})
                  <br />
                  <strong>Position:</strong> {payslip.line.position}
                </div>
                <div>
                  <strong>Branch:</strong> {payslip.line.branch}
                  <br />
                  <strong>Period:</strong> {payslip.run.period}
                </div>
              </div>

              <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
                <tbody>
                  <tr>
                    <td>Basic Salary</td>
                    <td className="num">{money(payslip.line.basicSalary)}</td>
                  </tr>
                  <tr>
                    <td>Allowances</td>
                    <td className="num">{money(payslip.line.allowances)}</td>
                  </tr>
                  <tr>
                    <td>Statutory & Other Deductions</td>
                    <td className="num">({money(payslip.line.deductions)})</td>
                  </tr>
                  <tr style={{ fontWeight: 800, fontSize: 15, background: '#f5f2eb' }}>
                    <td>NET PAY</td>
                    <td className="num">{money(payslip.line.netPay)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="modal-footer no-print">
              <button className="btn" onClick={() => setPayslip(null)}>
                Close
              </button>
              <button className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={14} /> Print Payslip
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
