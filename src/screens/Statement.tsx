import React, { useEffect, useState } from 'react';
import { useErp } from '../lib/erp';
import { daysAhead, normalizeWhatsAppPhone, today } from '../utils/format';
import { Paper, PaperTotals } from '../components/Kit';

interface L { id: number; date: string; memo: string; in: number; out: number }
/** straight from the books, so it always agrees with the balance */
export const Statement: React.FC<{ party: { id: string; name: string; phone?: string }; supplier?: boolean; onClose: () => void }> = ({ party, supplier, onClose }) => {
  const { store, s, money } = useErp(); const [from, setFrom] = useState(daysAhead(-90)); const [to, setTo] = useState(today()); const [d, setD] = useState<{ opening: number; closing: number; lines: L[] } | null>(null); const k = supplier ? -1 : 1;
  useEffect(() => { void store.ask('ledger', { code: supplier ? '2010' : '1100', partyId: party.id, from, to }).then((r) => r && setD(r)); }, [from, to]); // eslint-disable-line
  let run = (d?.opening || 0) * k; const end = (d?.closing || 0) * k; const wa = !supplier && party.phone ? `https://wa.me/${normalizeWhatsAppPhone(party.phone)}?text=${encodeURIComponent(`*${s.shopName}*\nStatement for ${party.name}\n${from} to ${to}\nBalance: ${money(end)}`)}` : undefined;
  return <Paper wide place={supplier ? 'report' : 'invoice'} title="Statement" onClose={onClose} whatsapp={wa} meta={[[supplier ? 'Supplier' : 'Customer', party.name], ['From', <input key="f" className="input no-frame" type="date" aria-label="From" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />], ['To', <input key="t" className="input no-frame" type="date" aria-label="To" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />]]}>{!d ? <p>Adding up…</p> : <><table><thead><tr><th>Date</th><th>What</th><th className="num">{supplier ? 'Billed' : 'Charged'}</th><th className="num">Paid</th><th className="num">Balance</th></tr></thead><tbody><tr><td className="mono">{from}</td><td>Brought forward</td><td /><td /><td className="num">{money(run)}</td></tr>{d.lines.map((l) => { const up = supplier ? l.out : l.in; const dn = supplier ? l.in : l.out; run = Math.round((run + up - dn) * 100) / 100; return <tr key={l.id}><td className="mono">{l.date}</td><td>{l.memo}</td><td className="num">{up ? money(up) : ''}</td><td className="num">{dn ? money(dn) : ''}</td><td className="num">{money(run)}</td></tr>; })}</tbody></table><PaperTotals rows={[[supplier ? 'We owe' : 'Balance to pay', money(end), true]]} /></>}</Paper>;
};
