import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  DollarSign,
  Plus,
} from 'lucide-react';
import type { AttendanceRecord, Employee, StaffAdvance } from '../types';
import { useErp } from '../lib/erp';
import { Empty, Field, MethodPick, Modal, opens, useBusy, useList } from './Kit';
import { askFirst } from '../lib/ask';
import { AdvanceEdit, CancelBox, RowTools, useWay } from '../screens/Edits';
import { useFind } from './Find';
import { StaffPick } from './Pick';

export const StaffHubView: React.FC<{ mode: 'daily_register' | 'advances_loans' }> = ({ mode }) => {
  const { store, notify: onNotify, open: look } = useErp();
  const { employees, attendance } = store;
  const onSaveAttendance = (r: Partial<AttendanceRecord>, _id?: string) => store.saveAttendance(r);
  const [selectedDate, setSelectedDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [savingAll, setSavingAll] = useState(false);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.active),
    [employees]
  );

  const RF = useFind(activeEmployees, { no: (e) => e.employeeCode, words: (e) => [e.fullName, e.position, e.branch, e.phone, attendance.find((r) => r.employeeId === e.id && r.date === selectedDate)?.no], hint: 'Number or name' });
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
                    <tr key={emp.id} {...opens(() => look('employee', emp.id))}>
                      <td className="mono">
                        <b>{emp.employeeCode}</b>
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

  return <Advances />;
};

/** advances and loans: give, take back, correct */
const Advances: React.FC = () => {
  const { store, money, can, notify, open: look } = useErp(); const way = useWay(); const all = [...store.staffAdvances].sort((a, b) => b.date.localeCompare(a.date) || b.advanceNumber.localeCompare(a.advanceNumber)); const [give, setGive] = useState(false); const [pay, setPay] = useState<StaffAdvance | null>(null); const [edit, setEdit] = useState<StaffAdvance | null>(null); const [stop, setStop] = useState<StaffAdvance | null>(null); const [see, setSee] = useState<StaffAdvance | null>(null); const [undo, setUndo] = useState<NonNullable<StaffAdvance['repayments']>[number] | null>(null); const fix = can('records.edit'); const may = can('staff.advances');
  const F = useFind(all, { no: (a) => a.advanceNumber, words: (a) => [a.employeeName, a.kind, a.reason, store.employees.find((e) => e.id === a.employeeId)?.employeeCode], hint: 'Number or name' }); const L = useList(F.rows, (a) => a.date); const open = all.filter((a) => a.status === 'Open'); const back = (a: StaffAdvance) => Math.round((a.amount - a.balanceRemaining) * 100) / 100; const now = see && store.staffAdvances.find((a) => a.id === see.id);
  return <div><div className="kpi-grid"><div className="kpi-card"><div className="kpi-label">Staff owe us</div><div className="kpi-value">{money(open.reduce((n, a) => n + a.balanceRemaining, 0))}</div><div className="kpi-sub">{open.length} open</div></div><div className="kpi-card"><div className="kpi-label">Taken back in the next pay run</div><div className="kpi-value">{money(open.reduce((n, a) => n + Math.min(a.monthlyDeduction, a.balanceRemaining), 0))}</div></div></div>
    <div className="panel"><div className="panel-header"><h2 className="panel-title">Staff advances and loans</h2><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{F.box}{L.dates}{may && <button className="btn btn-primary" onClick={() => setGive(true)}><Plus size={14} /> Advance or Loan</button>}</div></div>
      {F.none(L.kept.length, <Empty title="None yet" />, L.any) || <div className="table-wrap"><table className="erp-table"><thead><tr><th>No.</th><th>Date</th><th>Staff member</th><th>What for</th><th className="num">Amount</th><th className="num">Each month</th><th className="num">Still owed</th><th>Status</th><th /></tr></thead><tbody>{L.rows.map((a) => { const e = store.employees.find((x) => x.id === a.employeeId); return <tr key={a.id} {...opens(() => look('advance', a.id))} style={a.status === 'Cancelled' ? { opacity: 0.6 } : undefined}><td className="mono"><b>{a.advanceNumber}</b></td><td className="mono">{a.date}</td><td><b>{a.employeeName}</b><div className="mono" style={{ fontSize: 11 }}>{e?.employeeCode}{e && !e.active && ' (inactive)'}</div></td><td>{a.kind}<div style={{ fontSize: 12 }}>{a.reason}</div>{a.cancelReason && <div style={{ fontSize: 11.5, color: 'var(--danger)' }}>Cancelled: {a.cancelReason}</div>}</td><td className="num">{money(a.amount)}</td><td className="num">{money(a.monthlyDeduction)}</td><td className="num"><b>{money(a.balanceRemaining)}</b></td><td><span className={`badge ${a.status === 'Repaid' ? 'badge-success' : a.status === 'Cancelled' ? 'badge-danger' : 'badge-warning'}`}>{a.status === 'Repaid' ? 'Paid back' : a.status}</span></td><td><div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>{a.status === 'Open' && may && <button className="btn btn-sm btn-primary" onClick={() => setPay(a)}><DollarSign size={13} /> Repayment</button>}{!!a.repayments?.length && <button className="btn btn-sm" onClick={() => setSee(a)}>Repayments ({a.repayments.length})</button>}<RowTools id={a.id} no={a.advanceNumber} onEdit={fix && a.status !== 'Cancelled' ? () => setEdit(a) : undefined} />{fix && a.status === 'Open' && back(a) === 0 && <button className="btn btn-sm btn-danger-ghost" onClick={() => setStop(a)}>{a.kind === 'Staff Loan' ? 'Cancel Loan' : 'Cancel Advance'}</button>}</div></td></tr>; })}</tbody></table></div>}{L.pages}</div>
    {give && <Give onClose={() => setGive(false)} />}{pay && <Repay a={pay} onClose={() => setPay(null)} />}{edit && <AdvanceEdit a={edit} onClose={() => setEdit(null)} />}
    {stop && <CancelBox title={`Cancel ${stop.advanceNumber}?`} yes={stop.kind === 'Staff Loan' ? 'Cancel Loan' : 'Cancel Advance'} message={`${stop.advanceNumber}, ${money(stop.amount)} to ${stop.employeeName}, is taken out of the books and the money goes back to ${way(stop.paidFrom)}. The record stays, marked as cancelled. This cannot be undone.`} onClose={() => setStop(null)} onDone={async (why) => { const r = await store.act('advance_cancel', { id: stop.id, why }); if (r) notify(`${stop.advanceNumber} cancelled.`); return !!r; }} />}
    {now && <Modal title={`Repayments on ${now.advanceNumber}`} onClose={() => setSee(null)} footer={<button type="button" className="btn" onClick={() => setSee(null)}>Close</button>}><p style={{ marginTop: 0 }}>{now.employeeName} still owes <b>{money(now.balanceRemaining)}</b>. What payroll took back is on the pay runs.</p><table className="erp-table"><tbody>{now.repayments!.map((r) => <tr key={r.id} style={r.cancelled ? { opacity: 0.6 } : undefined}><td className="mono">{r.date}</td><td>{way(r.method)}<div style={{ fontSize: 11.5 }}>{r.by}</div>{r.cancelled && <div style={{ fontSize: 11.5, color: 'var(--danger)' }}>Cancelled: {r.cancelled}</div>}</td><td className="num"><b>{money(r.amount)}</b></td><td style={{ textAlign: 'right' }}>{fix && !r.cancelled && <button className="btn btn-sm btn-danger-ghost" onClick={() => setUndo(r)}>Cancel Repayment</button>}</td></tr>)}</tbody></table></Modal>}
    {undo && now && <CancelBox title="Cancel this repayment?" yes="Cancel Repayment" message={`${money(undo.amount)} paid on ${undo.date} is taken out of the books, and ${now.employeeName} owes it again on ${now.advanceNumber}. This cannot be undone.`} onClose={() => setUndo(null)} onDone={async (why) => !!(await store.act('advance_unpay', { id: now.id, paymentId: undo.id, why }))} />}</div>;
};
const Give: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { store, money, notify } = useErp(); const way = useWay(); const [f, setF] = useState({ who: '', kind: 'Salary Advance' as StaffAdvance['kind'], amount: '', monthly: '', from: 'Cash (USD)', reason: '' }); const [busy, run] = useBusy(); const e = store.employees.find((x) => x.id === f.who); const amt = Number(f.amount) || 0; const each = Number(f.monthly) || amt;
  return <Modal title="Give an advance or loan" onClose={onClose} onSubmit={() => run(async () => { if (!e) return; if (!(await askFirst('', f.kind === 'Staff Loan' ? 'Give Loan' : 'Give Advance', { title: `Give ${e.fullName} ${money(amt)}?`, changes: [['Kind', '', f.kind], ['Amount', '', money(amt)], ['Taken back each month', '', money(each)], ['Paid from', '', way(f.from)]] }))) return; if (await store.saveStaffAdvance({ employeeId: e.id, employeeName: e.fullName, kind: f.kind, amount: amt, monthlyDeduction: each, paidFrom: f.from, reason: f.reason.trim() || f.kind })) { notify('Saved.'); onClose(); } })} footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !e || amt <= 0}>{f.kind === 'Staff Loan' ? 'Give Loan' : 'Give Advance'}</button></>}><div className="form-grid"><Field label="Staff member" full><StaffPick required value={f.who} onPick={(id) => setF((o) => ({ ...o, who: id }))} /></Field><Field label="Kind"><select className="select" value={f.kind} onChange={(x) => setF({ ...f, kind: x.target.value as StaffAdvance['kind'] })}><option>Salary Advance</option><option>Staff Loan</option></select></Field><Field label="Paid from"><MethodPick accounts usdOnly value={f.from} onChange={(v) => setF({ ...f, from: v })} /></Field><Field label="Amount (US$)"><input className="input mono" type="number" min="0.01" step="0.01" required value={f.amount} onChange={(x) => setF({ ...f, amount: x.target.value })} /></Field><Field label="Taken back each month (US$)" hint="Empty means all of it in the next pay run"><input className="input mono" type="number" min="0.01" step="0.01" value={f.monthly} onChange={(x) => setF({ ...f, monthly: x.target.value })} /></Field><Field label="What is it for" full><input className="input" maxLength={200} value={f.reason} onChange={(x) => setF({ ...f, reason: x.target.value })} /></Field></div></Modal>;
};
const Repay: React.FC<{ a: StaffAdvance; onClose: () => void }> = ({ a, onClose }) => { const { store, money, notify } = useErp(); const [v, setV] = useState(Math.min(a.monthlyDeduction, a.balanceRemaining).toFixed(2)); const [by, setBy] = useState('Cash (USD)'); const [busy, run] = useBusy(); return <Modal wide={440} title={`Repayment on ${a.advanceNumber}`} onClose={onClose} onSubmit={() => run(async () => { if (await store.repayStaffAdvance(a, Number(v), by)) { notify(`${money(Number(v))} from ${a.employeeName} saved.`); onClose(); } })} footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>Save Repayment</button></>}><p style={{ marginTop: 0 }}>{a.employeeName} still owes <b>{money(a.balanceRemaining)}</b>.</p><div className="form-grid"><Field label="Paid back by"><MethodPick usdOnly accounts value={by} onChange={setBy} /></Field><Field label="Amount (US$)"><input className="input mono" type="number" min="0.01" max={a.balanceRemaining} step="0.01" required value={v} onChange={(e) => setV(e.target.value)} /></Field></div></Modal>; };
