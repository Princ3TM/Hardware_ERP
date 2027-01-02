import React, { useState } from 'react';
import { ArrowLeft, Hammer } from 'lucide-react';
import { changePassword, forgotPassword, PRACTICE, practiceTools, signIn, signUp } from '../lib/db';
import type { Erp } from '../hooks/useErpStore';
import { HardwareLoader } from '../components/HardwareLoader';
import { NewPass, useBusy } from '../components/Kit';

const Card: React.FC<{ title: string; children: React.ReactNode; onSubmit?: () => void }> = ({ title, children, onSubmit }) => (
  <div className="gate"><form className="gate-card" onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}><div className="brand-mark"><Hammer size={19} /></div><h1>{title}</h1>{children}</form></div>
);

/** the public website, or the copy of it the person came from. Only addresses we named ourselves, never just any page that links here */
const SITE = (() => { const l = (import.meta.env.VITE_SITE_URL || '').split(',').map((x) => x.trim()).filter((x) => x.startsWith('https://')); if (!l.length) return ''; let from = ''; try { from = document.referrer ? new URL(document.referrer).origin : ''; const was = sessionStorage.getItem('bf-site'); if (l.includes(from)) sessionStorage.setItem('bf-site', from); else if (was) from = was; } catch { /* the first one will do */ } return l.includes(from) ? from : l[0]; })();
const BackToSite: React.FC = () => (SITE ? <a className="gate-back" href={SITE}><ArrowLeft size={14} /> Back to the website</a> : null);

export const Gate: React.FC<{ store: Erp }> = ({ store }) => {
  const [mode, setMode] = useState<'in' | 'forgot' | 'up'>('in'); const [id, setId] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [name, setName] = useState(''); const [you, setYou] = useState(store.me?.name || ''); const [address, setAddress] = useState(''); const [phone, setPhone] = useState(''); const [busy, run] = useBusy();
  const go = (f: () => Promise<void>) => { setErr(''); setMsg(''); void run(async () => { try { await f(); } catch (e) { setErr((e as Error).message); } }); };
  const show = <>{(err || store.syncError) && <div className="gate-err" role="alert">{err || store.syncError}</div>}{msg && <p role="status"><b>{msg}</b></p>}</>;

  if (store.stage === 'starting') return <div className="gate"><HardwareLoader label="Opening BuildForge" /></div>;
  if (store.stage === 'password') return <Card title={store.recovering ? 'Choose a new password' : 'Choose your own password'} onSubmit={() => go(async () => { if (pw !== pw2) throw new Error('The two passwords are not the same'); await changePassword(pw, store.me?.name); setPw(''); setPw2(''); store.passwordDone(); })}>
    <p>{store.recovering ? 'Type a new password for your login.' : 'You were given a temporary password. Choose one only you know before you start.'}</p>
    <NewPass label="New password" value={pw} set={setPw} />
    <label className="field"><span className="field-name">Type it again</span><input className="input" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>{show}
    <button className="btn btn-primary" disabled={busy}>Save password</button><button type="button" className="btn" onClick={() => void store.leave()}>Sign out</button></Card>;
  if (store.stage === 'company' && store.noAccess) return <Card title="This login does not open BuildForge" onSubmit={() => undefined}><p style={{ margin: '0 0 14px' }}>It is not a staff login. If you work here, ask the owner to add you. If you shop with us, log in on the website instead.</p><button type="button" className="btn" onClick={() => void store.leave()}>Sign out</button><BackToSite /></Card>;
  if (store.stage === 'company') return <Card title="Set up your company" onSubmit={() => go(async () => { await store.createOrganization({ name, address, phone, yourName: you }); })}>
    {store.pendingInvites.map((i) => <button key={i.id} type="button" className="btn btn-primary" onClick={() => void store.acceptInvitation(i)}>Join {i.orgName} as {i.role}</button>)}
    <p>You can change everything later in Settings, and add your logo.</p>
    <label className="field"><span className="field-name">Company name</span><input className="input" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></label><label className="field"><span className="field-name">Your name</span><input className="input" required value={you} onChange={(e) => setYou(e.target.value)} /></label>
    <label className="field"><span className="field-name">Address</span><input className="input" value={address} onChange={(e) => setAddress(e.target.value)} /></label><label className="field"><span className="field-name">Phone</span><input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>{show}
    <button className="btn btn-primary" disabled={busy}>Create company</button><button type="button" className="btn" onClick={() => void store.leave()}>Sign out</button></Card>;
  if (mode === 'forgot') return <Card title="Forgot password" onSubmit={() => go(async () => { if (!id.includes('@')) throw new Error('If you sign in with a mobile number, ask your manager for a new password'); await forgotPassword(id); setMsg('If that email has a login, a link is on its way. It works once, for one hour.'); })}>
    <p>Enter your email and we will send a link. If you sign in with a mobile number, your manager can give you a new password.</p><label className="field"><span className="field-name">Email</span><input className="input" type="email" autoComplete="email" required value={id} onChange={(e) => setId(e.target.value)} /></label>{show}<button className="btn btn-primary" disabled={busy}>Send link</button><button type="button" className="btn" onClick={() => setMode('in')}>Back</button></Card>;
  if (mode === 'up') return <Card title="Start a new company" onSubmit={() => go(async () => { if (await signUp(id, pw)) await store.signedIn(); else setMsg('Check your email and open the link to finish.'); })}>
    <label className="field"><span className="field-name">Email</span><input className="input" type="email" autoComplete="email" required value={id} onChange={(e) => setId(e.target.value)} /></label><NewPass label="Password" value={pw} set={setPw} />{show}<button className="btn btn-primary" disabled={busy}>Continue</button><button type="button" className="btn" onClick={() => setMode('in')}>Back</button></Card>;
  return <Card title="Sign in to BuildForge" onSubmit={() => go(async () => { store.setSyncError(null); await signIn(id, pw); setPw(''); await store.signedIn(); })}>
    <label className="field"><span className="field-name">Email or mobile number</span><input className="input" autoComplete="username" required value={id} onChange={(e) => setId(e.target.value)} placeholder="you@shop.co.zw or 077 200 0000" /></label>
    <label className="field"><span className="field-name">Password</span><input className="input" type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></label>{show}
    <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button><button type="button" className="btn" onClick={() => setMode('forgot')}>Forgot password</button>{!PRACTICE && <button type="button" className="btn" onClick={() => setMode('up')}>Start a new company</button>}<BackToSite />
    {PRACTICE && <><p>Practice company. Sign in as anyone:</p>{practiceTools().PEOPLE.map((p) => <button key={p.id} type="button" className="btn" onClick={() => go(async () => { practiceTools().become(p.id); await store.signedIn(); })}>{p.name}, {p.role}</button>)}</>}</Card>;
};
