import { askFirst } from '../lib/ask';
import { LEAVE } from '../lib/unsaved';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera as CameraIcon, FileText, Paperclip, Printer, X } from 'lucide-react';
import { keepFile, openFile, PRACTICE, viewFile } from '../lib/db';
import { useErp } from '../lib/erp';
import type { BankPlace, KeptFile } from '../types';
import { RULES, weak } from '../../supabase/functions/staff/strong';
import { bankLines, lineOff } from '../utils/format';

export const Modal: React.FC<{ title: React.ReactNode; onClose: () => void; wide?: boolean | number; children: React.ReactNode; footer?: React.ReactNode; onSubmit?: () => void; own?: boolean }> = ({ title, onClose, wide, children, footer, onSubmit, own }) => {
  const [typed, setTyped] = useState(false); const hold = !!onSubmit && !own && typed; const leave = useUnsaved(hold, onClose); // typed work is never lost by a slip. `own` is for windows that compare old and new themselves
  const card = useRef<HTMLDivElement>(null); const shut = useRef(leave); shut.current = leave;
  useEffect(() => { const before = document.activeElement as HTMLElement | null; ([...(card.current?.querySelectorAll<HTMLElement>(own ? 'input:not([type=file]):not([type=checkbox]):not([role=combobox]):not([readonly]),select,textarea' : 'input:not([type=file]):not([type=checkbox]),select,textarea') || [])].find((x) => !x.closest('.panel')) || card.current)?.focus(); const k = (e: KeyboardEvent) => { const open = document.querySelectorAll('.modal-backdrop'); if (e.key === 'Escape' && open[open.length - 1]?.contains(card.current)) shut.current(); }; document.addEventListener('keydown', k); return () => { document.removeEventListener('keydown', k); before?.focus?.(); }; }, []); // eslint-disable-line
  const Box = onSubmit ? 'form' : 'div';
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !onSubmit) onClose(); }}>
      <div className="modal-card" ref={card} tabIndex={-1} role="dialog" aria-modal="true" style={{ maxWidth: typeof wide === 'number' ? wide : wide ? 860 : 520 }}>
        <Box style={{ display: 'contents' }} onSubmit={onSubmit ? (e: React.FormEvent) => { e.preventDefault(); e.stopPropagation(); onSubmit(); } : undefined} onChange={onSubmit && !own && !typed ? () => setTyped(true) : undefined}>
          <div className="modal-header"><h3 style={{ margin: 0, fontSize: 16 }}>{title}</h3><button type="button" className="btn btn-sm" onClick={leave} aria-label="Close"><X size={14} /></button></div>
          <div className="modal-body">{children}</div>
          {footer && <div className="modal-footer" onClickCapture={hold ? (e) => { const b = (e.target as HTMLElement).closest('button'); if (b?.type === 'button' && b.className === 'btn' && !b.dataset.keep) { e.preventDefault(); e.stopPropagation(); leave(); } } : undefined}>{footer}</div>}
        </Box>
      </div>
    </div>, document.body);
};
/** a row that opens its record: a click anywhere on it except on its own buttons, or Enter on the keyboard */
export const opens = (f?: () => void): React.HTMLAttributes<HTMLTableRowElement> => (!f ? {} : { className: 'click', tabIndex: 0, onClick: (e) => { const t = e.target as HTMLElement; if (!e.currentTarget.contains(t) || t.closest('button,a,input,select,textarea,label,summary') || window.getSelection()?.toString()) return; f(); }, onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); f(); } } }); // a window opened from a button in the row is not part of the row
export const Field: React.FC<{ label: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode; full?: boolean }> = ({ label, hint, children, full }) => (
  <label className="field" style={full ? { gridColumn: '1 / -1' } : undefined}><span className="field-name">{label}</span>{children}{hint && <small className="field-hint">{hint}</small>}</label>
);
/** choosing a password: shows what is still missing while it is typed */
export const NewPass: React.FC<{ label: string; value: string; set: (v: string) => void }> = ({ label, value, set }) => {
  const [see, setSee] = useState(false); const all = RULES.every(([, ok]) => ok(value)); const why = all ? weak(value) : '';
  return <div className="field"><label className="field"><span className="field-name">{label}</span><input className="input" type={see ? 'text' : 'password'} autoComplete="new-password" minLength={10} maxLength={72} required value={value} onChange={(e) => set(e.target.value)} /></label><ul className="pass-rules" aria-label="The password needs">{RULES.map(([l, ok]) => <li key={l} className={ok(value) ? 'ok' : ''}>{l}</li>)}</ul>{why && <small className="field-hint" role="alert"><b>{why}</b></small>}<label className="tick-line" style={{ fontSize: 12.5 }}><input type="checkbox" checked={see} onChange={(e) => setSee(e.target.checked)} /> Show the password</label></div>;
};
export const Tick: React.FC<{ on: boolean; set: (v: boolean) => void; label: React.ReactNode; hint?: React.ReactNode; disabled?: boolean }> = ({ on, set, label, hint, disabled }) => (
  <label className="tick"><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => set(e.target.checked)} /><span><b>{label}</b>{hint && <small>{hint}</small>}</span></label>
);
export const Empty: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => <div className="empty-state" style={{ padding: 32 }}><h3>{title}</h3>{children && <p>{children}</p>}</div>;

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const PRESETS: { id: string; label: string }[] = [{ id: 'all', label: 'Any date' }, { id: 'today', label: 'Today' }, { id: 'yesterday', label: 'Yesterday' }, { id: 'week', label: 'This week' }, { id: 'month', label: 'This month' }, { id: 'last', label: 'Last month' }, { id: 'year', label: 'This year' }];
export function presetDates(id: string): [string, string] { const n = new Date(); const y = n.getFullYear(), m = n.getMonth(), d = n.getDate(); const t = iso(n); return id === 'today' ? [t, t] : id === 'yesterday' ? [iso(new Date(y, m, d - 1)), iso(new Date(y, m, d - 1))] : id === 'week' ? [iso(new Date(y, m, d - ((n.getDay() + 6) % 7))), t] : id === 'month' ? [iso(new Date(y, m, 1)), t] : id === 'last' ? [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))] : id === 'year' ? [`${y}-01-01`, t] : ['', '9999']; }
/** a list with a date choice on top and pages below */
export function useList<T>(list: T[], dateOf: (x: T) => string, per = 50) {
  const [pre, setPre] = useState('all'); const [page, setPage] = useState(1); const [own, setOwn] = useState<[string, string]>(['', '']); const [f, t] = pre === 'own' ? [own[0], own[1] || '9999'] : presetDates(pre); const kept = pre === 'all' ? list : list.filter((x) => { const d = (dateOf(x) || '').slice(0, 10); return d >= f && d <= t; }); const pages = Math.max(1, Math.ceil(kept.length / per)); const at = Math.min(page, pages);
  useEffect(() => { setPage(1); }, [list.length]); return { rows: kept.slice((at - 1) * per, at * per), kept, any: () => { setPre('all'); setPage(1); }, dates: <><select className="select" aria-label="Dates" style={{ width: 130 }} value={pre} onChange={(e) => { setPre(e.target.value); setPage(1); }}>{PRESETS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}<option value="own">Choose dates</option></select>{pre === 'own' && <><input className="input" type="date" aria-label="From date" style={{ width: 145 }} value={own[0]} onChange={(e) => { setOwn([e.target.value, own[1]]); setPage(1); }} /><input className="input" type="date" aria-label="To date" style={{ width: 145 }} value={own[1]} onChange={(e) => { setOwn([own[0], e.target.value]); setPage(1); }} /></>}</>, pages: pages > 1 ? <div className="pager no-print"><button type="button" className="btn btn-sm" disabled={at <= 1} onClick={() => setPage(at - 1)}>Earlier page</button><span>Page {at} of {pages}, {kept.length} in all</span><button type="button" className="btn btn-sm" disabled={at >= pages} onClick={() => setPage(at + 1)}>Next page</button></div> : null };
}

/** stops a second press while the first is still being saved */
export function useBusy() { const [busy, setBusy] = useState(false); const lock = useRef(false); const run = async <T,>(f: () => Promise<T>): Promise<T | undefined> => { if (lock.current) return; lock.current = true; setBusy(true); try { return await f(); } finally { lock.current = false; setBusy(false); } }; return [busy, run] as const; }

/** keeps typed work from being lost: asks before closing, and before the page itself is left */
export function useUnsaved(dirty: boolean, close: () => void) {
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; }; window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f); }, [dirty]);
  const asking = useRef(false); return () => { if (!dirty) { close(); return; } if (asking.current) return; asking.current = true; void askFirst(...LEAVE).then((y) => { asking.current = false; if (y) close(); }); };
}

/** asks for a reason before something is undone or changed */
export const ReasonBox: React.FC<{ title: string; message?: React.ReactNode; action: string; danger?: boolean; onDone: (reason: string) => Promise<boolean>; onClose: () => void }> = ({ title, message, action, danger, onDone, onClose }) => {
  const [why, setWhy] = useState(''); const [busy, run] = useBusy();
  return <Modal title={title} onClose={onClose} onSubmit={() => run(async () => { if (await onDone(why.trim())) onClose(); })} footer={<><button type="button" className="btn" onClick={onClose}>Back</button><button className={`btn ${danger ? 'btn-danger-ghost' : 'btn-primary'}`} disabled={busy || why.trim().length < 4}>{action}</button></>}>
    {message && <p style={{ marginTop: 0, fontSize: 13.5 }}>{message}</p>}<Field label="Reason" hint="Kept in the activity log"><input className="input" required minLength={4} maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} /></Field></Modal>;
};

/** the ways to pay that are switched on, with bank and cash accounts below them when wanted */
export const MethodPick: React.FC<{ value: string; onChange: (v: string) => void; accounts?: boolean; usdOnly?: boolean; id?: string }> = ({ value, onChange, accounts, usdOnly, id }) => {
  const { store, s } = useErp(); const ms = s.methods.filter((m) => m.active !== false && (!usdOnly || m.currency === 'USD')); const ac = accounts ? store.bankAccounts.filter((a) => a.active && !['till', 'transit'].includes(a.purpose || '') && !(a.purpose || '').startsWith('method:') && !ms.some((m) => m.accountId === a.id) && (!usdOnly || a.currency === 'USD')) : []; // an account that is a way to pay by itself is listed once
  return <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>{ms.map((m) => <option key={m.name} value={m.name}>{m.name === 'Cash (ZWG)' ? 'Cash (ZiG)' : m.name}</option>)}{ac.length > 0 && <optgroup label="Accounts">{ac.map((a) => <option key={a.id} value={a.id}>{a.accountName}</option>)}</optgroup>}{value && !ms.some((m) => m.name === value) && !ac.some((x) => x.id === value) && <option value={value}>{store.bankAccounts.find((x) => x.id === value)?.accountName || value}</option>}</select>; // one that is switched off now still shows on old records
};
export const methodCurrency = (store: ReturnType<typeof useErp>['store'], m: string) => store.settings.methods.find((x) => x.name === m)?.currency || store.bankAccounts.find((a) => a.id === m || a.accountName === m)?.currency || 'USD';

export const FILES = 'image/*,application/pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** photos and documents kept as proof on a record */
export const Proofs: React.FC<{ forId: string; older?: KeptFile[] }> = ({ forId, older = [] }) => {
  const { store, can, notify } = useErp(); const here = store.files.filter((f) => f.forId === forId); const mine = [...older.filter((f) => !here.some((x) => x.id === f.id)), ...here]; const [busy, run] = useBusy(); const box = useRef<HTMLInputElement>(null); const add = (f: File) => void run(async () => { try { await keepFile(store.activeOrgId, forId, f); await store.refresh(); notify('File attached.'); } catch (x) { notify((x as Error).message); } });
  const open = async (f: KeptFile) => { try { if (f.mime.startsWith('image/') || f.mime === 'application/pdf') { await viewFile(f.path); return; } const u = await openFile(f.path); const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.download = f.name; a.click(); } catch (e) { notify((e as Error).message); } };
  return <span className="proofs">{mine.map((f) => <button key={f.id} type="button" className="btn btn-sm" title={`${f.by}, ${f.at}`} onClick={() => open(f)}><FileText size={12} /> {f.name.length > 18 ? f.name.slice(0, 16) + '…' : f.name}</button>)}
    {can('files.add') && <><input ref={box} type="file" hidden accept={FILES} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) add(f); }} /><button type="button" className="btn btn-sm" disabled={busy} title="Attach a photo or document" onClick={() => box.current?.click()}><Paperclip size={12} /> {busy ? 'Sending…' : mine.length ? 'Add' : 'Attach'}</button><Camera disabled={busy} onShot={add} /></>}</span>;
};
/** opens the camera on a phone. A laptop shows the usual file window */
export const Camera: React.FC<{ onShot: (f: File) => void; disabled?: boolean; big?: boolean }> = ({ onShot, disabled, big }) => { const box = useRef<HTMLInputElement>(null); return <><input ref={box} type="file" hidden accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onShot(f); }} /><button type="button" className={`btn ${big ? '' : 'btn-sm'} touch-only`} disabled={disabled} onClick={(e) => { e.preventDefault(); box.current?.click(); }}><CameraIcon size={big ? 15 : 12} /> Take a photo</button></>; };
/** choose files now, attach them once the record has been saved */
export const FilePick: React.FC<{ files: File[]; set: (f: File[]) => void; label?: string }> = ({ files, set, label = 'Photo or document (optional)' }) => {
  const { can } = useErp(); if (!can('files.add')) return null;
  return <Field label={label} hint="JPG, PNG, PDF or Word, up to 6 MB each" full><input className="input" type="file" multiple accept={FILES} onChange={(e) => set([...(e.target.files || [])].slice(0, 5))} /><Camera onShot={(f) => set([...files, f].slice(0, 5))} />{files.length > 0 && <small className="field-hint">{files.map((f) => f.name).join(', ')}</small>}</Field>;
};
export async function attachAll(org: string, forId: string, files: File[], notify: (m: string) => void) { for (const f of files) try { await keepFile(org, forId, f); } catch (e) { notify(`Saved, but ${f.name} was not attached: ${(e as Error).message}`); } }

const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** opening hours in as few words as possible: Mon to Fri 07:30 to 17:00 */
function hoursLines(s: { erpConfig?: unknown }): string[] {
  const c = (s.erpConfig || {}) as { hoursOnReceipt?: boolean; openingHours?: Record<string, { open: string; close: string; closed: boolean }> }; if (!c.hoursOnReceipt || !c.openingHours) return []; const t = (d: string) => { const h = c.openingHours![d]; return !h || h.closed ? 'closed' : `${h.open} to ${h.close}`; }; const out: string[] = [];
  for (let i = 0; i < 7; ) { let j = i; while (j < 6 && t(WEEK[j + 1]) === t(WEEK[i])) j++; out.push(`${WEEK[i].slice(0, 3)}${j > i ? ` to ${WEEK[j].slice(0, 3)}` : ''} ${t(WEEK[i])}`); i = j + 1; } return ['Open ' + out.join(', ')];
}
/** till rolls print edge to edge, office paper keeps a margin */
function printPaper(narrow: boolean): boolean { let el = document.getElementById('bf-page') as HTMLStyleElement | null; if (!el) { el = document.createElement('style'); el.id = 'bf-page'; document.head.appendChild(el); } el.textContent = `@page { margin: ${narrow ? '2mm' : '14mm'}; }`; let began = false; const on = () => { began = true; }; window.addEventListener('beforeprint', on); window.print(); window.removeEventListener('beforeprint', on); return began; }

/** anything printed or sent: the company's logo, name and details on top, and its bank details if wanted */
export const Paper: React.FC<{ place: BankPlace; title: string; number?: string; meta?: [string, React.ReactNode][]; children: React.ReactNode; onClose: () => void; whatsapp?: string; receipt?: boolean; hideTax?: boolean; wide?: boolean; extra?: React.ReactNode; printNow?: boolean }> = ({ place, title, number, meta, children, onClose, whatsapp, receipt, hideTax, wide, extra, printNow }) => {
  const { s, notify } = useErp(); const [bank, setBank] = useState(!!s.showBank[place]); const [narrow, setNarrow] = useState(!!receipt); const lines = bank ? bankLines({ ...s, showBank: { [place]: true } }, place) : [];
  useEffect(() => { document.body.classList.add('paper-open'); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', k); return () => { document.body.classList.remove('paper-open'); document.removeEventListener('keydown', k); }; }, []); // eslint-disable-line
  const print = () => { if (!printPaper(narrow) && PRACTICE) notify('This practice page is not allowed to print. The real system prints.'); };
  useEffect(() => { if (!printNow) return; const shut = () => onClose(); const mouse = window.matchMedia('(pointer: fine)').matches; if (mouse) window.addEventListener('afterprint', shut); const t = setTimeout(print, 300); return () => { clearTimeout(t); window.removeEventListener('afterprint', shut); }; }, []); // eslint-disable-line -- on a computer the paper closes itself after printing, so the till is ready
  return createPortal(<div className="modal-backdrop paper-back"><div className="modal-card" style={{ maxWidth: narrow ? 420 : wide ? 980 : 760 }} role="dialog" aria-modal="true">
    <div className="modal-header no-print"><h3 style={{ margin: 0, fontSize: 16 }}>{title} {number}</h3><button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close"><X size={14} /></button></div>
    <div className="modal-body"><div className={`paper ${narrow ? `paper-roll receipt-paper-${s.receiptPaperMm === 58 ? 58 : 80}` : ''}`}>
      <header className="paper-head">{s.logoDataUrl && <img src={s.logoDataUrl} alt="" />}<div className="paper-co"><h2>{s.shopName}</h2>{s.address && <div>{s.address}</div>}<div>{[s.phone, s.email, s.website].filter(Boolean).join(' · ')}</div>{!hideTax && (s.taxNumber || (s.vatRegistered && s.vatNumber)) && <div>{[s.taxNumber && `TIN ${s.taxNumber}`, s.vatRegistered && s.vatNumber && `VAT No. ${s.vatNumber}`].filter(Boolean).join(' · ')}</div>}</div><div className="paper-title"><strong>{title}</strong>{number && <div className="mono">{number}</div>}</div></header>
      {meta && meta.length > 0 && <dl className="paper-meta">{meta.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {children}{lines.length > 0 && <div className="paper-bank"><b>Bank details</b>{lines.map((l) => <div key={l}>{l}</div>)}</div>}
      {(place === 'receipt' || place === 'invoice') && hoursLines(s).map((l) => <p key={l} className="paper-note">{l}</p>)}
      {(place === 'receipt' || place === 'invoice') && s.returnsPolicy && <p className="paper-note">{s.returnsPolicy}</p>}{s.receiptFooter && place !== 'report' && <p className="paper-note"><b>{s.receiptFooter}</b></p>}
    </div></div>
    <div className="modal-footer no-print" style={{ flexWrap: 'wrap', gap: 8 }}>{s.bankAccounts.length > 0 && <label className="tick-line"><input type="checkbox" checked={bank} onChange={(e) => setBank(e.target.checked)} /> Bank details</label>}{(receipt || place === 'invoice') && <label className="tick-line"><input type="checkbox" checked={narrow} onChange={(e) => setNarrow(e.target.checked)} /> Till roll</label>}<span style={{ flex: 1 }} />{extra}{whatsapp && <a className="btn btn-success" href={whatsapp} target="_blank" rel="noopener noreferrer">Send by WhatsApp</a>}<button type="button" className="btn btn-primary" onClick={print}><Printer size={14} /> Print or save as PDF</button></div>
  </div></div>, document.body);
};
/** under an item on any paper: what it cost before, and what came off */
export const Off: React.FC<{ line: Parameters<typeof lineOff>[0] }> = ({ line }) => { const { money } = useErp(); const o = lineOff(line); return o.off > 0 ? <div className="paper-off">Discount {o.pct}%: -{money(o.off)}</div> : null; };
export const PaperTotals: React.FC<{ rows: [string, string, boolean?][] }> = ({ rows }) => <div className="paper-totals">{rows.map(([k, v, big]) => <div key={k} className={big ? 'big' : ''}><span>{k}</span><span className="mono">{v}</span></div>)}</div>;

export function downloadCsv(name: string, rows: (string | number | undefined)[][]) { // a cell that starts like a formula is made plain, so a spreadsheet cannot run it
  const csv = '\ufeff' + rows.map((r) => r.map((c) => { let v = String(c ?? ''); if (/^[=+@\t\r]/.test(v) || (/^-/.test(v) && Number.isNaN(Number(v)))) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; }).join(',')).join('\n');
  const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
