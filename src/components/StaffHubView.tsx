import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  DollarSign,
  PiggyBank,
  Plus,
} from 'lucide-react';
import type {
  AttendanceRecord,
  CurrencyCode,
  Employee,
  ShopSettings,
  StaffAdvance,
} from '../types';
import { formatMoney } from '../utils/format';
import { useErp } from '../lib/erp';
import { Empty, MethodPick, useList } from './Kit';
import { useFind } from './Find';
import { StaffPick } from './Pick';

export const StaffHubView: React.FC<{ mode: 'daily_register' | 'advances_loans' }> = ({ mode }) => {
  const { store, s: settings, displayCurrency, notify: onNotify, can } = useErp();
  const { employees, attendance, staffAdvances } = store;
  const onSaveAttendance = (r: Partial<AttendanceRecord>, _id?: string) => store.saveAttendance(r);
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [selectedDate, setSelectedDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [savingAll, setSavingAll] = useState(false);

  // Advances modal
  const [advModal, setAdvModal] = useState(false);
  const [advEmpId, setAdvEmpId] = useState('');
  const [advKind, setAdvKind] = useState<StaffAdvance['kind']>('Salary Advance');
  const [advAmount, setAdvAmount] = useState(100);
  const [advMonthly, setAdvMonthly] = useState(50);
  const [advPaidFrom, setAdvPaidFrom] = useState('Cash (USD)');
  const [advReason, setAdvReason] = useState('');

  // Repayment modal
  const [repayTarget, setRepayTarget] = useState<StaffAdvance | null>(null);
  const [repayAmt, setRepayAmt] = useState(0);
  const [repayBy, setRepayBy] = useState('Cash (USD)');

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.active),
    [employees]
  );

  const RF = useFind(activeEmployees, { no: (e) => e.employeeCode, words: (e) => [e.fullName, e.position, e.branch, e.phone, attendance.find((r) => r.employeeId === e.id && r.date === selectedDate)?.no], hint: 'Number or name' });
  const AF = useFind(staffAdvances, { no: (a) => a.advanceNumber, words: (a) => [a.employeeName, a.kind, a.reason, employees.find((e) => e.id === a.employeeId)?.employeeCode], hint: 'Number or name' });
  const AL = useList(AF.rows, (a) => a.date);
  const dateMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of attendance) {
      if (r.date === selectedDate) map.set(r.employeeId, r);
    }
    return map;
  }, [attendance, selectedDate]);

  const registerStats = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    for (const emp of activeEmployees) {
      const r = dateMap.get(emp.id);
      if (r?.status === 'Present' || r?.status === 'Half Day') present += 1;
      else if (r?.status === 'Late') late += 1;
      else if (r?.status === 'Absent' || r?.status === 'Leave') absent += 1;
    }
    return { present, late, absent, unmarked: activeEmployees.length - present - late - absent };
  }, [activeEmployees, dateMap]);

  const advStats = useMemo(() => {
    const open = staffAdvances.filter((a) => a.status === 'Open');
    const totalOutstanding = open.reduce((s, a) => s + a.balanceRemaining, 0);
    const monthlyRecovery = open.reduce((s, a) => s + Math.min(a.monthlyDeduction, a.balanceRemaining), 0);
    return { openCount: open.length, totalOutstanding, monthlyRecovery };
  }, [staffAdvances]);

  const markEmployee = async (
    emp: Employee,
    status: AttendanceRecord['status']
  ) => {
    const existing = dateMap.get(emp.id);
    const nowTime = new Date().toTimeString().slice(0, 5);
    const ok = await onSaveAttendance(
      {
        date: selectedDate,
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeName: emp.fullName,
        branch: emp.branch,
        status,
        clockIn:
          status === 'Present' || status === 'Late' || status === 'Half Day'
            ? existing?.clockIn || nowTime
            : undefined,
        clockOut: existing?.clockOut,
        note: existing?.note,
      },
      existing?.id
    );
    if (ok) onNotify(`Marked ${emp.fullName} as ${status} (${selectedDate}).`);
  };

  const handleMarkAllPresent = async () => {
    setSavingAll(true);
    for (const emp of activeEmployees) {
      const existing = dateMap.get(emp.id);
      if (!existing) {
        await onSaveAttendance({
          date: selectedDate,
          employeeId: emp.id,
          employeeCode: emp.employeeCode,
          employeeName: emp.fullName,
          branch: emp.branch,
          status: 'Present',
          clockIn: '08:00',
        });
      }
    }
    setSavingAll(false);
    onNotify(`Marked remaining staff Present for ${selectedDate}.`);
  };

  const handleCreateAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === advEmpId);
    if (!emp || advAmount <= 0) return;
    const ok = await store.saveStaffAdvance({
      employeeId: emp.id,
      employeeName: emp.fullName,
      kind: advKind,
      amount: Number(advAmount),
      monthlyDeduction: Math.max(1, Number(advMonthly) || Number(advAmount)),
      paidFrom: advPaidFrom,
      reason: advReason.trim() || advKind,
    });
    if (ok) {
      setAdvModal(false);
      setAdvEmpId('');
      setAdvReason('');
      onNotify(`Issued ${advKind} of ${money(advAmount)} to ${emp.fullName}.`);
    }
  };

  if (mode === 'daily_register') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Present Today</div>
            <div className="kpi-value" style={{ color: 'var(--success)' }}>
              {registerStats.present}
            </div>
            <div className="kpi-sub">On duty ({selectedDate})</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Late Arrivals</div>
            <div className="kpi-value" style={{ color: 'var(--warning)' }}>
              {registerStats.late}
            </div>
            <div className="kpi-sub">Checked in after start</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Absent / On Leave</div>
            <div className="kpi-value" style={{ color: 'var(--danger)' }}>
              {registerStats.absent}
            </div>
            <div className="kpi-sub">Recorded absences</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Not Yet Marked</div>
            <div className="kpi-value">{registerStats.unmarked}</div>
            <div className="kpi-sub">{activeEmployees.length} active staff</div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <CalendarCheck size={18} color="#d45d1e" />
              <h3 style={{ margin: 0 }}>Daily Register — Who Came In</h3>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {RF.box}
              <input
                type="date"
                className="input"
                style={{ width: 160 }}
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={savingAll || activeEmployees.length === 0}
                onClick={handleMarkAllPresent}
              >
                <CheckCircle2 size={14} />{' '}
                {savingAll ? 'Marking...' : 'Mark All Present'}
              </button>
            </div>
          </div>
          <div className="table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Staff Member</th>
                  <th>Branch</th>
                  <th>Clock In</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Mark Attendance</th>
                </tr>
              </thead>
              <tbody>
                {RF.rows.map((emp) => {
                  const rec = dateMap.get(emp.id);
                  return (
                    <tr key={emp.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {emp.employeeCode}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{emp.fullName}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {emp.position}
                        </div>
                      </td>
                      <td>{emp.branch}</td>
                      <td className="mono">{rec?.clockIn || '—'}{rec?.no && <div style={{ fontSize: 11 }}>{rec.no}</div>}</td>
                      <td>
                        {rec ? (
                          <span
                            className={`badge ${
                              rec.status === 'Present'
                                ? 'badge-success'
                                : rec.status === 'Late' || rec.status === 'Half Day'
                                  ? 'badge-warning'
                                  : 'badge-danger'
                            }`}
                          >
                            {rec.status}
                          </span>
                        ) : (
                          <span className="badge badge-neutral">Unmarked</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 5, flexWrap: 'wrap' }}>
                          {(['Present', 'Late', 'Half Day', 'Absent', 'Leave'] as const).map(
                            (st) => (
                              <button
                                key={st}
                                type="button"
                                className={`btn btn-sm ${
                                  rec?.status === st ? 'btn-primary' : 'btn-secondary'
                                }`}
                                style={{ padding: '3px 8px', fontSize: 11.5 }}
                                onClick={() => markEmployee(emp, st)}
                              >
                                {st}
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {activeEmployees.length > 0 && RF.rows.length === 0 && <tr><td colSpan={6}>{RF.none(0, null)}</td></tr>}
                {activeEmployees.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      Add staff members under Staff & Payroll → Staff to use the Daily Register.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Outstanding Advances & Loans</div>
          <div className="kpi-value" style={{ color: 'var(--accent)' }}>
            {money(advStats.totalOutstanding)}
          </div>
          <div className="kpi-sub">{advStats.openCount} open balances</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Scheduled Monthly Recovery</div>
          <div className="kpi-value">{money(advStats.monthlyRecovery)}</div>
          <div className="kpi-sub">Deductible on next pay run</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Total Issued Records</div>
          <div className="kpi-value">{staffAdvances.length}</div>
          <div className="kpi-sub">Advances & staff loans</div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <PiggyBank size={18} color="#d45d1e" />
            <h3 style={{ margin: 0 }}>Staff Advances & Loans</h3>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{AF.box}{AL.dates}<button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setAdvModal(true)}
          >
            <Plus size={14} /> Issue Advance / Loan
          </button></div>
        </div>
        <div className="table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Ref #</th>
                <th>Date</th>
                <th>Staff Member</th>
                <th>Type & Reason</th>
                <th className="num">Issued</th>
                <th className="num">Monthly Ded.</th>
                <th className="num">Balance Due</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {AL.rows.map((a) => (
                <tr key={a.id}>
                  <td className="mono" style={{ fontWeight: 600 }}>{a.advanceNumber}</td>
                  <td className="mono">{a.date}</td>
                  <td style={{ fontWeight: 600 }}>{a.employeeName}<div className="mono" style={{ fontSize: 11, fontWeight: 400 }}>{employees.find((e) => e.id === a.employeeId)?.employeeCode}</div></td>
                  <td>
                    <span className="badge badge-neutral" style={{ marginRight: 6 }}>{a.kind}</span>
                    <span style={{ fontSize: 12.5 }}>{a.reason}</span>
                  </td>
                  <td className="num mono">{money(a.amount)}</td>
                  <td className="num mono">{money(a.monthlyDeduction)}/mo</td>
                  <td className="num mono" style={{ fontWeight: 700, color: a.balanceRemaining > 0 ? 'var(--danger)' : 'var(--success)' }}>
                    {money(a.balanceRemaining)}
                  </td>
                  <td>
                    <span className={`badge ${a.status === 'Repaid' ? 'badge-success' : 'badge-warning'}`}>
                      {a.status}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {a.status === 'Open' ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => {
                          setRepayTarget(a);
                          setRepayAmt(Math.min(a.monthlyDeduction, a.balanceRemaining));
                        }}
                      >
                        <DollarSign size={13} /> Record Repayment
                      </button>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Settled</span>
                    )}
                  </td>
                </tr>
              ))}
              {staffAdvances.length > 0 && AL.kept.length === 0 && <tr><td colSpan={9}>{AF.none(0, <Empty title="Nothing in these dates" />, AL.any)}</td></tr>}
              {staffAdvances.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No staff advances or loans recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Issue Advance Modal */}
      {advModal && (
        <div className="modal-backdrop" onClick={() => setAdvModal(false)}>
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Issue Staff Advance or Loan</h3>
              <button className="btn btn-sm" onClick={() => setAdvModal(false)}>Close</button>
            </div>
            <form onSubmit={handleCreateAdvance}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label className="field-label">Staff Member</label>
                  <StaffPick required value={advEmpId} onPick={setAdvEmpId} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="field-label">Type</label>
                    <select className="input" value={advKind} onChange={(e) => setAdvKind(e.target.value as StaffAdvance['kind'])}>
                      <option value="Salary Advance">Salary Advance</option>
                      <option value="Staff Loan">Staff Loan</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Paid From</label>
                    <MethodPick accounts value={advPaidFrom} onChange={setAdvPaidFrom} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="field-label">Amount (USD)</label>
                    <input type="number" min={1} step="0.01" className="input mono" value={advAmount} onChange={(e) => setAdvAmount(Number(e.target.value))} required />
                  </div>
                  <div>
                    <label className="field-label">Monthly Deduction (USD)</label>
                    <input type="number" min={1} step="0.01" className="input mono" value={advMonthly} onChange={(e) => setAdvMonthly(Number(e.target.value))} required />
                  </div>
                </div>
                <div>
                  <label className="field-label">Reason / Notes</label>
                  <input className="input" placeholder="e.g. Mid-month salary advance" value={advReason} onChange={(e) => setAdvReason(e.target.value)} required />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAdvModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Issue & Post</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Repayment Modal */}
      {repayTarget && (
        <div className="modal-backdrop" onClick={() => setRepayTarget(null)}>
          <div className="modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Record Repayment — {repayTarget.advanceNumber}</h3>
              <button className="btn btn-sm" onClick={() => setRepayTarget(null)}>Close</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await store.repayStaffAdvance(repayTarget, repayAmt, repayBy);
                if (ok) {
                  onNotify(`Recorded repayment of ${money(repayAmt)} for ${repayTarget.employeeName}.`);
                  setRepayTarget(null);
                }
              }}
            >
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Staff: <strong>{repayTarget.employeeName}</strong> · Remaining Balance: <strong>{money(repayTarget.balanceRemaining)}</strong>
                </div>
                <div>
                  <label className="field-label">Paid back by</label><MethodPick usdOnly accounts value={repayBy} onChange={setRepayBy} /><label className="field-label" style={{ marginTop: 10, display: "block" }}>Amount (US$)</label>
                  <input type="number" min={0.01} max={repayTarget.balanceRemaining} step="0.01" className="input mono" value={repayAmt} onChange={(e) => setRepayAmt(Number(e.target.value))} required />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setRepayTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Confirm Repayment</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
