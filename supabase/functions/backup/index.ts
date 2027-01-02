// Backups. Woken by the database's own clock at night, or by the owner pressing a button. The keys below live only in the server's settings.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { AwsClient } from 'npm:aws4fetch@1.0.20';
import { piece, readContents, restore, run, worryText, type Env, type Store, type Worry } from './engine.ts';
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const get = (k: string) => (Deno.env.get(k) || '').trim(); const URL_ = get('SUPABASE_URL'), ANON = get('SUPABASE_ANON_KEY'), KEY = get('SUPABASE_SERVICE_ROLE_KEY');
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const say = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } }); const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const NEED = ['R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'BACKUP_PASSWORD']; const missing = () => NEED.filter((k) => !get(k));
const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };

/** the outside storage, spoken to the way Amazon S3 is. Cloudflare R2 understands the same words */
function bucket(): Store {
  const aws = new AwsClient({ accessKeyId: get('R2_ACCESS_KEY_ID'), secretAccessKey: get('R2_SECRET_ACCESS_KEY'), service: 's3', region: 'auto' }); const root = `${new URL(get('R2_ENDPOINT')).origin}/${get('R2_BUCKET')}`; const at = (k: string) => `${root}/${k.split('/').map(encodeURIComponent).join('/')}`;
  const ask = async (u: string, i: RequestInit, okay = [200, 204]) => { let r: Response; try { r = await aws.fetch(u, i as any); } catch { throw new Error('The outside storage did not answer'); } if (okay.includes(r.status)) return r; await r.body?.cancel(); throw new Error(r.status === 403 || r.status === 401 ? 'The outside storage refused the key. Check the R2 key and bucket name' : `The outside storage said no (${r.status})`); };
  return {
    async put(k, b) { await (await ask(at(k), { method: 'PUT', body: b as Uint8Array<ArrayBuffer>, headers: { 'Content-Type': 'application/octet-stream' } })).body?.cancel(); },
    async get(k) { const r = await ask(at(k), { method: 'GET' }, [200, 404]); if (r.status === 404) { await r.body?.cancel(); return null; } return new Uint8Array(await r.arrayBuffer()); },
    async del(k) { await (await ask(at(k), { method: 'DELETE' }, [200, 204, 404])).body?.cancel(); },
    async list(prefix) { const all = new Map<string, number>(); let next = ''; const un = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#\d+);/g, (_, x) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' } as Record<string, string>)[x] ?? String.fromCharCode(+x.slice(1)));
      do { const q = new URLSearchParams({ 'list-type': '2', prefix, ...(next ? { 'continuation-token': next } : {}) }); const t = await (await ask(`${root}?${q}`, { method: 'GET' })).text(); for (const m of t.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) { const k = m[1].match(/<Key>([\s\S]*?)<\/Key>/), z = m[1].match(/<Size>(\d+)<\/Size>/); if (k) all.set(un(k[1]), +(z?.[1] ?? 0)); } next = un(t.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)?.[1] || ''); } while (next); return all; },
  };
}
async function mail(to: string[], subject: string, text: string): Promise<string> { // '' when it went
  const key = get('RESEND_API_KEY'); if (!key) return 'No email key has been added'; const people = get('WARN_EMAIL') ? [get('WARN_EMAIL')] : to; if (!people.length) return 'No owner has an email address';
  try { const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: get('RESEND_FROM') || 'BuildForge <onboarding@resend.dev>', to: people, subject, text }) }); if (r.ok) { await r.body?.cancel(); return ''; } const j = await r.json().catch(() => ({})); return String(j.message || `The email service said no (${r.status})`).slice(0, 200); } catch { return 'The email service did not answer'; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { action, org, id, ...b } = await req.json(); const admin = createClient(URL_, KEY, opts); const rpc = async (fn: string, p: unknown = {}) => { const { data, error } = await admin.rpc('bf_backup', { fn, p }); if (error) throw new Error(error.message); return data; };
    const shelf = (path: string) => admin.storage.from(/^[0-9a-f-]{36}\//.test(path) ? 'proofs' : 'media'); // papers are private, shop pictures are open
    const env = (): Env => { const m = missing(); if (m.length) throw new Error('The outside storage is not connected yet'); return { rpc, store: bucket(), password: get('BACKUP_PASSWORD'), files: { async get(path) { const { data, error } = await shelf(path).download(path); if (error || !data) throw new Error('not read'); return new Uint8Array(await data.arrayBuffer()); }, async put(path, x) { const { error } = await shelf(path).upload(path, x as Uint8Array<ArrayBuffer>, { contentType: TYPES[path.split('.').pop()!.toLowerCase()] || 'application/octet-stream' }); if (error && !/exist/i.test(error.message)) throw new Error('A document could not be put back: ' + error.message); } } }; };

    if (action === 'tick') { // the clock. It proves itself with a pass that works once
      if (!(await rpc('token', { token: b.token })).ok) return say({ why: 'Not allowed' }, 401); let more = false;
      if (missing().length) { let w; while ((w = await rpc('next'))) await rpc('fail', { id: w.id, why: 'The outside storage is not connected yet' }); }
      else { const t0 = Date.now(); const r = await run(env()); more = 'more' in r || (!('idle' in r) && Date.now() - t0 < 60000); }
      for (const w of (await rpc('worries')) as Worry[]) { const t = worryText(w); const bad = await mail(w.to, t.subject, t.text); if (bad) console.error('Warning email not sent:', bad); await rpc('worried', { org: w.org, problem: bad || null, retry: !!bad && !!get('RESEND_API_KEY') }); }
      if (more) { const { token } = await rpc('again'); const next = fetch(`${URL_}/functions/v1/backup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'tick', token }) }).then((r) => r.body?.cancel()).catch(() => 0); if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(Promise.race([next, new Promise((k) => setTimeout(k, 2000))])); }
      return say({ more });
    }

    // everything else is a person, and the database says whether that person is the owner of that company
    const me = createClient(URL_, ANON, { ...opts, global: { headers: { Authorization: req.headers.get('Authorization') || '' } } }); const { data: may, error } = await me.rpc('bf', { fn: 'backup_may', p: { org } }); if (error || may?.org !== org) return say({ why: error?.message || 'Not allowed' }, 403);
    if (action === 'status') return say({ storage: !missing().length, missing: missing(), mail: !!get('RESEND_API_KEY') });
    if (action === 'test_mail') { const { data } = await me.auth.getUser((req.headers.get('Authorization') || '').replace(/^Bearer /, '')); const why = await mail(data.user?.email ? [data.user.email] : [], 'BuildForge test email', `This is a test. Warnings about the backups of ${may.company} will come here.`); return why ? say({ why }, 400) : say({ to: get('WARN_EMAIL') || data.user?.email }); }
    if (action === 'run') return say(await run(env(), { id, org }));
    if (action === 'contents') return say((await readContents(env(), org, id)).m);
    if (action === 'piece') return new Response((await piece(env(), org, id, { part: b.part, path: b.path })) as Uint8Array<ArrayBuffer>, { headers: { ...cors, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } });
    if (action === 'restore') { if (b.typed !== 'RESTORE') return say({ why: 'Type RESTORE to go on' }, 400); return say(await restore(env(), { org, id, by: may.name, at: Number(b.at) || 0 })); }
    return say({ why: 'Unknown request' }, 400);
  } catch (e) { return say({ why: (e as Error).message || 'Something went wrong. Try again' }, 400); }
});
