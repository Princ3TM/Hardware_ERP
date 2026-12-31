import React, { useEffect, useState } from 'react';
import { call, NetError } from '../lib/db';
import type { Asking } from '../hooks/useErpStore';
import { useErp } from '../lib/erp';
import { Modal, useBusy } from '../components/Kit';

/** a manager types their PIN at the till. The server checks it; the PIN never stays on the device */
export const Approve: React.FC<{ ask: Asking }> = ({ ask }) => {
  const { store } = useErp(); const [who, setWho] = useState<{ id: string; name: string }[] | null>(null); const [id, setId] = useState(''); const [pin, setPin] = useState(''); const [err, setErr] = useState(''); const [busy, run] = useBusy();
  useEffect(() => { call('approvers', { org: store.activeOrgId }).then((r: { id: string; name: string }[]) => { setWho(r); setId(r[0]?.id || ''); }).catch((e) => setErr((e as Error).message)); }, []); // eslint-disable-line
  const send = () => run(async () => { setErr(''); try { const r = await call('approve', { org: store.activeOrgId, approver: id, pin, needs: ask.needs }); setPin(''); if (r.ok) ask.answer(r.id); else setErr(r.why); } catch (e) { setErr(e instanceof NetError ? 'Approval needs the internet' : (e as Error).message); } });
  return <Modal title={ask.title} wide={420} onClose={() => ask.answer(null)} onSubmit={send} footer={<><button type="button" className="btn" onClick={() => ask.answer(null)}>Cancel</button><button className="btn btn-primary" disabled={busy || !id || pin.length < 4}>Approve</button></>}>
    <ul style={{ margin: '0 0 14px', paddingLeft: 18, fontSize: 13.5 }}>{ask.needs.map((n) => <li key={n.action}>{n.why}</li>)}</ul>
    {who?.length === 0 ? <p className="gate-err">Nobody has a PIN yet. A manager sets theirs by pressing their name at the top.</p> : <><label className="field"><span className="field-name">Who is approving</span><select className="select" value={id} onChange={(e) => { setId(e.target.value); setPin(''); }}>{(who || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
      <label className="field" style={{ marginTop: 10 }}><span className="field-name">PIN</span><input className="input mono" type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></label>
      <div className="pinpad">{['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => <button key={k} type="button" className="btn" aria-label={k === 'C' ? 'Clear' : k === '⌫' ? 'Delete' : k} onClick={() => setPin((p) => (k === 'C' ? '' : k === '⌫' ? p.slice(0, -1) : (p + k).slice(0, 8)))}>{k}</button>)}</div></>}
    {err && <p className="gate-err" role="alert">{err}</p>}</Modal>;
};
