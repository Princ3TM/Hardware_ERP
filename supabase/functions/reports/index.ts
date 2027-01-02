// Sends the emails that wait in the outbox: automated reports and low stock alerts. Only the database's own clock can wake it, with a pass that works once.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { fileName, orderEmail, reportEmail, reportPdf, stockEmail, type OrderNote, type Report, type StockNote } from './render.ts';
const get = (k: string) => (Deno.env.get(k) || '').trim(); const say = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
interface Letter { id: string; kind: string; to_addr: string; title: string; body: Report | StockNote | OrderNote; top: { name: string; address?: string; phone?: string; color?: string } }
async function send(l: Letter): Promise<{ why: string; final: boolean } | null> { // null when it went
  const key = get('RESEND_API_KEY'); if (!key) return { why: 'The email service is not connected yet', final: true };
  const m = l.kind === 'order' ? orderEmail(l.body as OrderNote, l.title, l.top) : l.kind === 'stock' ? stockEmail(l.body as StockNote, l.title, l.top) : reportEmail(l.body as Report, l.title, l.top); const attachments: { filename: string; content: string }[] = [];
  if (l.kind === 'report' && (l.body as Report).size !== 'simple') { const r = l.body as Report; attachments.push({ filename: fileName(l.title, r, 'pdf'), content: b64(new Uint8Array(await (await reportPdf(r, l.title, { name: l.top.name, lines: [l.top.address || '', l.top.phone || ''] })).arrayBuffer())) }); }
  try { const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `buildforge-${l.id}` }, body: JSON.stringify({ from: get('RESEND_FROM') || 'BuildForge <onboarding@resend.dev>', to: [l.to_addr], ...m, ...(attachments.length ? { attachments } : {}) }) });
    if (r.ok) { await r.body?.cancel(); return null; } const j = await r.json().catch(() => ({})); const said = String(j.message || `The email service said no (${r.status})`).slice(0, 250);
    if (r.status === 403 && /own email|verify a domain|testing emails/i.test(said)) return { why: 'Until your own web domain is added in Resend, emails can only go to the address you joined Resend with.', final: true }; return { why: said, final: r.status >= 400 && r.status < 500 && r.status !== 429 && r.status !== 409 }; } catch { return { why: 'The email service did not answer', final: false }; }
}
Deno.serve(async (req) => {
  try {
    const { action, token } = await req.json(); if (action !== 'tick') return say({ why: 'Unknown request' }, 400); const db = createClient(get('SUPABASE_URL'), get('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } }); const rpc = async (fn: string, p: unknown = {}) => { const { data, error } = await db.rpc('bf_reports', { fn, p }); if (error) throw new Error(error.message); return data; };
    if (!(await rpc('token', { token })).ok) return say({ why: 'Not allowed' }, 401); const t0 = Date.now(); let n = 0, l: Letter | null;
    while (Date.now() - t0 < 90000 && (l = (await rpc('next')) as Letter | null)) { let bad: { why: string; final: boolean } | null; try { bad = await send(l); } catch (e) { bad = { why: 'The report could not be made: ' + (e as Error).message, final: false }; } if (bad) { console.error('Email not sent:', bad.why); await rpc('not_sent', { id: l.id, ...bad }); } else { await rpc('sent', { id: l.id }); n++; } await new Promise((k) => setTimeout(k, 600)); } // the email service allows two a second
    return say({ sent: n });
  } catch (e) { return say({ why: (e as Error).message || 'Something went wrong' }, 400); }
});
