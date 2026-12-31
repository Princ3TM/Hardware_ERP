// The sign-in helper. It does the few things a browser must never do: make logins, reset passwords, and sign in with a mobile number.
// Who may do what is still decided by the database (public.bf), asked with the caller's own sign-in.
import { createClient } from 'npm:@supabase/supabase-js@2';
const URL_ = Deno.env.get('SUPABASE_URL')!, ANON = Deno.env.get('SUPABASE_ANON_KEY')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const say = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } }); const no = (why: string, status = 400) => say({ why }, status);
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { action, org, ...b } = await req.json(); const admin = createClient(URL_, KEY, opts); const svc = async (fn: string, p: unknown) => { const { data, error } = await admin.rpc('bf_staff', { fn, p }); if (error) throw new Error(error.message); return data; };
    if (action === 'login') {
      const f = await svc('login', { mobile: String(b.mobile || '') }); if (f.why) return no(f.why, 401);
      const { data, error } = await createClient(URL_, ANON, opts).auth.signInWithPassword({ email: f.email, password: String(b.password || '') }); await svc('login_result', { userId: f.userId, ok: !error }); if (error || !data.session) return no('The number or password is not right', 401);
      return say({ session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token } });
    }
    const me = createClient(URL_, ANON, { ...opts, global: { headers: { Authorization: req.headers.get('Authorization') || '' } } }); const ask = async (fn: string, p: Record<string, unknown>) => { const { data, error } = await me.rpc('bf', { fn, p: { org, ...p } }); if (error) throw Object.assign(new Error(error.message), { plain: true }); return data; };
    const weak = (s: unknown) => typeof s !== 'string' || s.length < 8 || s.length > 72;
    if (action === 'add') { if (weak(b.password)) return no('Use at least 8 letters or numbers'); const { password, ...person } = b; const r = await ask('user_add', person); if (r.invited) return say({ invited: true });
      const { data, error } = await admin.auth.admin.createUser({ email: r.loginEmail, password: String(password), email_confirm: true }); if (error || !data.user) { await svc('undo_add', { memberId: r.memberId }); return no(/registered|exists/i.test(error?.message || '') ? 'That login already exists' : 'The login could not be made: ' + error?.message); }
      await svc('link', { memberId: r.memberId, userId: data.user.id }); return say({ added: true }); }
    if (action === 'reset') { if (weak(b.password)) return no('Use at least 8 letters or numbers'); const r = await ask('user_reset_check', { id: b.id }); const { error } = await admin.auth.admin.updateUserById(r.userId, { password: String(b.password) }); if (error) return no('The password could not be changed: ' + error.message); const who = await ask('me', {}); await svc('temp', { memberId: r.memberId, by: who.name || who.email }); return say({ reset: true }); }
    if (action === 'move_email') { const r = await ask('user_save', b); if (r.moveEmail) { const { error } = await admin.auth.admin.updateUserById(r.moveEmail.userId, { email: r.moveEmail.email, email_confirm: true }); if (error) return no('The email could not be changed: ' + error.message); await svc('moved', r.moveEmail); } return say({}); }
    return no('Unknown request');
  } catch (e) { return no((e as { plain?: boolean }).plain ? (e as Error).message : 'Something went wrong. Try again', 400); }
});
