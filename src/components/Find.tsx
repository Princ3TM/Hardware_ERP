import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useErp } from '../lib/erp';
import { rank, sift } from '../lib/find';

/** kinds that a device only holds the last months of. The server is asked for the rest */
const LONG = new Set(['sale', 'expense', 'payment', 'activity', 'bankTx', 'adjustment', 'stockTransfer', 'document', 'journal', 'hqCash', 'shift']);
export const FindBox: React.FC<{ q: string; set: (q: string) => void; hint?: string; label?: string; busy?: boolean; onEnter?: () => void; width?: number | string }> = ({ q, set, hint = 'Number or name', label = 'Search', busy, onEnter, width = 230 }) => {
  const box = useRef<HTMLInputElement>(null);
  return <span className="find-box" style={{ width }}><Search size={14} className={busy ? 'find-busy' : ''} /><input ref={box} className="input" type="text" inputMode="search" autoComplete="off" aria-label={label} placeholder={hint} value={q} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.stopPropagation(); set(''); } if (e.key === 'Enter') { e.preventDefault(); onEnter?.(); } }} />{q && <button type="button" title="Clear" aria-label="Clear search" onClick={() => { set(''); box.current?.focus(); }}><X size={13} /></button>}</span>;
};

export interface FindBy<T> { /** the kind of record, so that older ones can be fetched */ kind?: string; no: (x: T) => string | undefined; words?: (x: T) => (string | number | undefined | null)[]; hint?: string; /** everything on this page before its filters, to say when a match is hidden by one */ all?: T[]; /** puts the page's filters back to showing everything */ reset?: () => void }
/** a search box for a list. It searches only this page's records, and every one of them, old ones too */
export function useFind<T>(list: T[], by: FindBy<T>) {
  const { store } = useErp(); const [q, setQ] = useState(''); const [asked, setAsked] = useState(''); const t = q.trim(); const older = !!by.kind && LONG.has(by.kind) && !!store.from && store.online; const waiting = older && !!t && asked !== t;
  useEffect(() => { if (!older || !t) return; let on = true; const w = window.setTimeout(() => { void store.look(by.kind!, t).then(() => { if (on) setAsked(t); }); }, 300); return () => { on = false; clearTimeout(w); }; }, [t, older]); // eslint-disable-line
  const rows = sift(list, q, by.no, by.words);
  return { q, setQ, rows, waiting, box: <FindBox q={q} set={setQ} hint={by.hint} busy={waiting} />,
    /** what to show instead of an empty table. `shown` is how many rows are left after every filter */
    none: (shown: number, empty: React.ReactNode, open?: () => void): React.ReactNode => { if (shown > 0) return null; if (!t) return empty; if (waiting) return <div className="empty-state" style={{ padding: 32 }}><p>Looking through older records…</p></div>; const hidden = (by.all || list).filter((x) => rank(q, by.no(x), by.words?.(x)) >= 0).length; return <div className="empty-state" style={{ padding: 32 }}>{hidden > 0 && (by.reset || open) ? <><h3>{hidden} found for “{t}”, but hidden by the filters on this page</h3><button type="button" className="btn btn-primary" onClick={() => { by.reset?.(); open?.(); }}>Show them</button></> : <><h3>No record found for “{t}”</h3><button type="button" className="btn" onClick={() => setQ('')}>Clear search</button></>}</div>; } };
}
