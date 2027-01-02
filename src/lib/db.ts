// The one way to the database. Every screen asks through call(). It is either Supabase (the real company) or a practice company inside this browser.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type * as Practice from './practice';
import { weak } from '../../supabase/functions/staff/strong';
import { checkHere, forget, remember, startShut, tabOnly } from './shut';

const env = import.meta.env;
export const PRACTICE = !env.VITE_SUPABASE_URL;

/** No internet, or the server is not answering. Nothing is wrong with what was typed. */
export class NetError extends Error { maybe = false; } // maybe: it was sent, and only the answer was lost, so it may have been saved
const lost = (m: string) => Object.assign(new NetError(m), { maybe: true });
export class SignedOut extends Error {}
/** The rules said no. `code` tells the screen what to do next (approval, open a till, and so on). */
export class RuleError extends Error {
  code: string; detail: unknown;
  constructor(message: string, code = '', detail: unknown = null) { super(message); this.code = code; this.detail = detail; }
}
if (!PRACTICE) startShut();
export interface Person { id: string; name: string; email: string }

let sb: SupabaseClient | null = null;
let practice: typeof Practice | null = null;
export const supabase = () => (sb ??= createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, { auth: { flowType: 'pkce', storage: tabOnly } }));
export const practiceTools = () => practice!;
export async function startPractice(say: (t: string) => void) { practice = await import('./practice'); await practice.boot(say); }

let pretendOff = false;
const watchers = new Set<() => void>();
export const isOnline = () => !pretendOff && (PRACTICE || navigator.onLine);
export const pretendOffline = (v: boolean) => { pretendOff = v; watchers.forEach((f) => f()); };
export const isPretending = () => pretendOff;
export function watchNet(f: () => void) {
  watchers.add(f); window.addEventListener('online', f); window.addEventListener('offline', f);
  return () => { watchers.delete(f); window.removeEventListener('online', f); window.removeEventListener('offline', f); };
}

const parse = (d: unknown) => { try { return typeof d === 'string' ? JSON.parse(d) : d; } catch { return d; } };
export async function call<T = any>(fn: string, p: Record<string, unknown> = {}): Promise<T> {
  if (!isOnline()) throw new NetError('No internet');
  if (PRACTICE) return practice!.run(fn, p) as Promise<T>;
  if (here) await goOnline();
  let timer = 0;
  const gone = new Promise<never>((_, bad) => { timer = window.setTimeout(() => bad(lost('The internet is too slow')), 20000); });
  let r;
  try { r = await Promise.race([supabase().rpc('bf', { fn, p }), gone]); } catch (e) { throw e instanceof NetError ? e : lost('The internet dropped'); } finally { clearTimeout(timer); }
  if (!r.error) return r.data as T;
  const c = r.error.code || '';
  if (c === '28000' || r.status === 401 || /^PGRST30/.test(c)) throw new SignedOut('Please sign in again');
  if (c === 'P0001' || c === '42501' || /^BF/.test(c)) throw new RuleError(r.error.message, c, parse(r.error.details));
  if (r.status === 429) throw new NetError('The server is busy. Wait a moment');
  if (!r.status || r.status >= 500 || /^(08|53|57|PGRST0)|^(40001|40P01|55P03)$/.test(c)) throw lost(r.status ? 'The server did not answer' : 'The internet dropped');
  throw new RuleError(`BuildForge could not finish this, so nothing was saved. Try again. If it happens again, send this code to support: ${c || r.status}`, 'BF900'); // never the database's own words
}

// ---- signing in ----
let here: { uid: string; email: string; id: string; password: string } | null = null; let joining: Promise<void> | null = null; // signed in while the internet was down. Only in memory, until the real sign-in can be done
function goOnline(): Promise<void> { return (joining ??= (async () => { const w = here!; try { await realSignIn(w.id, w.password); here = null; } catch (e) { if (/internet|did not answer/i.test((e as Error).message)) throw new NetError('The internet is not steady yet'); here = null; throw new SignedOut('Please sign in again'); } })().finally(() => { joining = null; })); }
export async function currentPerson(): Promise<Person | null> {
  if (PRACTICE) return practice!.current();
  if (here) return { id: here.uid, name: '', email: here.email };
  const { data } = await supabase().auth.getSession(); const u = data.session?.user;
  return u ? { id: u.id, name: '', email: u.email || '' } : null;
}
export async function signIn(id: string, password: string): Promise<void> {
  if (PRACTICE) return practice!.signIn(id, password); here = null;
  if (isOnline()) try { await realSignIn(id, password); return; } catch (e) { if (!/^No internet|did not answer/.test((e as Error).message)) throw e; } // the phone says it is connected, but nothing gets through
  here = { ...(await checkHere(id, password)), id, password };
}
async function realSignIn(id: string, password: string): Promise<void> {
  if (id.includes('@')) { const { data, error } = await supabase().auth.signInWithPassword({ email: id.trim().toLowerCase(), password }); if (error) throw new Error(/fetch/i.test(error.message) ? 'No internet' : 'The email or password is not right'); void remember(id, password, data.user.id, data.user.email || ''); return; }
  const r = await staff('login', { mobile: id, password });
  const { data, error } = await supabase().auth.setSession(r.session); if (error || !data.user) throw new Error('Could not sign in. Try again'); void remember(id, password, data.user.id, data.user.email || '');
}
export const signOut = async () => { if (PRACTICE) return practice!.signOut(); if (here) { here = null; return; } await supabase().auth.signOut({ scope: 'local' }); };
export async function forgotPassword(email: string) {
  if (PRACTICE) return;
  const { error } = await supabase().auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: window.location.origin + window.location.pathname });
  if (error) throw new Error(/rate|seconds/i.test(error.message) ? 'Wait a minute, then try again' : 'The email could not be sent. Try again later');
}
export async function changePassword(password: string, who = '') {
  const why = weak(password, who); if (why) throw new Error(why);
  if (PRACTICE) return practice!.changePassword(password);
  const { data, error } = await supabase().auth.updateUser({ password }); if (data.user) forget(data.user.id);
  if (error) throw new Error(/different/i.test(error.message) ? 'Choose a password you have not used before' : /weak|leak|pwned/i.test(error.message) ? 'That password is too easy to guess' : 'The password could not be saved. Try again');
}
export async function signUp(email: string, password: string): Promise<boolean> {
  if (PRACTICE) throw new Error('This is the practice company');
  const why = weak(password, email); if (why) throw new Error(why); const { data, error } = await supabase().auth.signUp({ email: email.trim().toLowerCase(), password });
  if (error) throw new Error(/disabled|not allowed/i.test(error.message) ? 'New sign-ups are switched off. Ask the owner to add you' : error.message);
  return !!data.session;
}
/** things only the server may do: make a login, reset a password, sign in with a mobile number */
export async function staff(action: 'login' | 'add' | 'reset' | 'move_email', body: Record<string, unknown>): Promise<any> {
  if (PRACTICE) return practice!.staff(action, body);
  const { data, error } = await supabase().functions.invoke('staff', { body: { action, ...body } });
  if (error) { let why = 'The server did not answer. Try again'; try { why = (await (error as any).context.json()).why || why; } catch { /* keep the plain message */ } throw new Error(why); }
  return data;
}

/** backups are made and opened on the server, because the keys must never reach a browser. The practice company uses the same code with a stand-in for the outside storage */
export async function backups(action: 'status' | 'test_mail' | 'run' | 'contents' | 'piece' | 'restore', body: Record<string, unknown>): Promise<any> {
  if (!isOnline()) throw new NetError('Backups need the internet');
  if (PRACTICE) return practice!.backups(action, body);
  const { data, error } = await supabase().functions.invoke('backup', { body: { action, ...body } });
  if (error) { let why = 'The server did not answer. Try again'; try { why = (await (error as any).context.json()).why || why; } catch { /* keep the plain message */ } throw new Error(why); }
  return data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data;
}

// ---- photos and documents ----
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf', 'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx' };
/** makes a photo small enough to send over a phone connection */
async function shrink(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bmp = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
    return (await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', 0.78))) || file;
  } catch { return file; }
}
export async function keepFile(org: string, forId: string, file: File, more: Record<string, unknown> = {}) {
  if (!isOnline()) throw new NetError('Attach the file when the internet is back');
  if (!file.type && /\.docx?$/i.test(file.name)) file = new File([file], file.name, { type: /x$/i.test(file.name) ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/msword' }); // some phones do not say what a Word file is
  if (!EXT[file.type]) throw new Error('Use a photo (JPG, PNG), a PDF or a Word file');
  const blob = await shrink(file); if (blob.size > 6 * 1024 * 1024) throw new Error('That file is bigger than 6 MB');
  const path = `${org}/${crypto.randomUUID()}.${EXT[blob.type] || 'jpg'}`;
  if (PRACTICE) await practice!.putFile(path, blob);
  else { const { error } = await supabase().storage.from('proofs').upload(path, blob, { contentType: blob.type }); if (error) throw new Error('The file could not be sent. Try again'); }
  const r = await call<{ id: string; oldPath?: string }>('file', { org, forId, path, name: file.name, mime: blob.type, size: blob.size, ...more });
  if (r?.oldPath) await dropFile(r.oldPath).catch(() => undefined); // the one it replaces
  return r;
}
/** the record is already gone, so the server lets the file itself be removed */
export async function dropFile(path: string) { if (PRACTICE) return practice!.dropFile(path); const { error } = await supabase().storage.from('proofs').remove([path]); if (error) throw new Error('The file could not be removed'); }
export async function openFile(path: string): Promise<string> {
  if (PRACTICE) return practice!.fileUrl(path);
  const { data, error } = await supabase().storage.from('proofs').createSignedUrl(path, 300); if (error || !data) throw new Error('The file could not be opened'); return data.signedUrl;
}
/** opens a file in its own tab. The tab is made at once, while the press still counts, because phones block one that comes later */
export async function viewFile(path: string) {
  let w: Window | null = null; try { w = window.open('', '_blank'); if (w) w.opener = null; } catch { w = null; }
  try { const u = await openFile(path); if (w) { w.location.href = u; return; } const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { w?.close(); throw e; }
}
