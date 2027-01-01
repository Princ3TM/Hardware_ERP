// Unfinished sales and purchases. A draft has no number and changes nothing in stock or in the books. It is kept on the server, so it can be finished on any device.
import React, { useState } from 'react';
import { FilePen } from 'lucide-react';
import type { Draft, DraftType } from '../types';
import { useErp } from '../lib/erp';
import { Modal, useBusy } from '../components/Kit';
import { askFirst } from '../lib/ask';
import { FindBox } from '../components/Find';
import { sift } from '../lib/find';

/** a draft opened on one screen that is finished on another */
export const resumeAt: { draft: Draft | null } = { draft: null };

/** "Drafts (2)". Opens the list of unfinished work of this kind. `here` is what is kept only on this device, because there was no internet */
export const DraftsButton: React.FC<{ type: DraftType; onResume: (d: Draft) => void; here?: Draft[]; dropHere?: (id: string) => void; small?: boolean }> = ({ type, onResume, here = [], dropHere, small }) => {
  const { store, money } = useErp(); const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [busy, run] = useBusy(); const all = [...here, ...store.drafts.filter((d) => d.type === type)]; if (!all.length && !open) return null;
  const rows = sift(all, q, () => undefined, (d) => [d.party, d.note, d.by, d.branch, d.at]); const local = new Set(here.map((d) => d.id)); const name = (d: Draft) => d.party || d.note || 'No name yet';
  const drop = async (d: Draft) => { if (await askFirst(`${name(d)}, ${d.lines ? `${d.lines} item(s), ` : ''}${money(d.total || 0)}, saved by ${d.by} on ${d.at}. Nothing in stock or in the books changes. This cannot be undone.`, 'Delete Draft', { title: 'Delete this draft?', danger: true })) await run(async () => { if (local.has(d.id)) dropHere?.(d.id); else await store.removeDraft(d.id); }); };
  return <><button type="button" className={`btn ${small ? 'btn-sm' : ''}`} onClick={() => setOpen(true)}><FilePen size={small ? 13 : 14} /> Drafts ({all.length})</button>
    {open && <Modal wide={820} title="Drafts" onClose={() => setOpen(false)} footer={<button className="btn" onClick={() => setOpen(false)}>Close</button>}><p style={{ marginTop: 0, fontSize: 13.5 }}>Work that was started and not finished. A draft has no number, keeps no goods aside and is not in any report. It gets its number when you save it for real.</p>{all.length > 8 && <div style={{ marginBottom: 10 }}><FindBox q={q} set={setQ} hint="Name, person or date" width="100%" /></div>}
      {!rows.length ? <p>{q ? `No record found for “${q}”` : 'No drafts left.'}</p> : <div className="draft-list">{rows.map((d) => <div key={d.id} className="draft-row"><div className="draft-what"><b>{name(d)}</b>{d.party && d.note && <small>{d.note}</small>}<small>{[d.lines ? `${d.lines} item(s)` : '', `saved ${d.at}`, `by ${d.by}`, d.changedBy ? `changed by ${d.changedBy}` : ''].filter(Boolean).join(' · ')}</small>{local.has(d.id) && <small style={{ color: 'var(--warning)' }}>On this device only</small>}</div><b className="mono">{money(d.total || 0)}</b><div className="draft-do"><button type="button" className="btn btn-sm btn-primary" onClick={() => { setOpen(false); onResume(d); }}>Resume</button><button type="button" className="btn btn-sm btn-danger-ghost" disabled={busy} onClick={() => void drop(d)}>Delete Draft</button></div></div>)}</div>}</Modal>}</>;
};

/** the button in a form's footer */
export const KeepDraft: React.FC<{ type: DraftType; id?: string; form: Record<string, unknown>; party?: string; note?: string; total?: number; lines?: number; branch?: string; files?: number; onKept: () => void; disabled?: boolean }> = ({ type, id, form, party, note, total, lines, branch, files, onKept, disabled }) => {
  const { store, notify } = useErp(); const [busy, run] = useBusy();
  return <button type="button" className="btn" data-keep="1" disabled={busy || disabled || !(party || note || total || lines)} title="Keep it and finish later. It gets no number yet" onClick={() => void run(async () => { const r = await store.saveDraft({ id, type, party, note, total: Number(total) || 0, lines, branch, form }); if (r) { notify(files ? 'Draft saved. Photos and documents are not kept in a draft, so attach them again when you finish it.' : 'Draft saved. Open it again from Drafts.'); onKept(); } })}>{busy ? 'Saving…' : 'Save as Draft'}</button>;
};

/** a day that was simply "today" when the draft was made is today again when it is finished */
export const dayOf = (form: Record<string, any>, k: string, now: string): string => (!form[k] || form[k] === form.day ? now : String(form[k]));
/** the lines of a draft, without items that have left the stock list since */
export function linesOf<T extends { productId?: string; name: string; kind?: string }>(list: unknown, products: { id: string }[], notify: (m: string) => void): T[] {
  const all = (Array.isArray(list) ? list : []) as T[]; const have = new Set(products.map((p) => p.id)); const kept = all.filter((l) => l && (!l.productId || l.kind === 'free' || have.has(l.productId))); if (kept.length < all.length) notify(`No longer in the stock list, so left out: ${all.filter((l) => !kept.includes(l)).map((l) => l?.name || 'an item').join(', ')}`); return kept;
}
