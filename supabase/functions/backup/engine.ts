// Makes, checks, opens and puts back backups. It knows nothing about where it runs: the server function gives it the real
// database and the real outside storage, the practice company gives it stand-ins, and the tests use the same code as both.
export interface Store { put(key: string, b: Uint8Array): Promise<void>; get(key: string): Promise<Uint8Array | null>; del(key: string): Promise<void>; list(prefix: string): Promise<Map<string, number>> }
export interface Files { get(path: string): Promise<Uint8Array>; put(path: string, b: Uint8Array): Promise<void> }
export type Rpc = (fn: string, p?: Record<string, unknown>) => Promise<any>;
export interface Env { rpc: Rpc; store: Store; files: Files; password: string; /** stop and carry on in a new call after this long, or this much work */ ms?: number; bytes?: number }
export interface Part { table: string; rows: number; key: string; sha: string; bytes: number }
export interface Doc { path: string; keyId: string; bytes: number; sha: string }
export interface Manifest { app: 'BuildForge'; version: 1; id: string; org: string; company: string; kind: string; at: string; counts: Record<string, number>; keyId: string; parts: Part[]; files: Doc[] }
type Bytes = Uint8Array<ArrayBuffer>;

const te = new TextEncoder(), td = new TextDecoder(); const MAGIC = te.encode('BFB1'); const HEAD = 33; // name 4, squeezed or not 1, salt 16, iv 12. The lock adds 16 at the end
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (b: Uint8Array) => hex(await crypto.subtle.digest('SHA-256', b as Bytes));
const through = async (b: Uint8Array, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b as Bytes]).stream().pipeThrough(s as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());

export interface Lock { id: string; close(b: Uint8Array, name: string, squeeze: boolean): Promise<Uint8Array>; open(b: Uint8Array, name: string): Promise<Uint8Array> }
/** One key for each company, made from the backup password. The name of the file is sealed in too, so files cannot be swapped around. */
export async function makeLock(password: string, org: string): Promise<Lock> {
  if ((password || '').length < 16) throw new Error('The backup password is missing or shorter than 16 letters'); const salt = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode('buildforge-backup:' + org))).slice(0, 16);
  const raw = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200000 }, await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveBits']), 256);
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); const id = (await sha256(new Uint8Array([...new Uint8Array(raw), ...te.encode('id')]))).slice(0, 8);
  return { id,
    async close(b, name, squeeze) { const iv = crypto.getRandomValues(new Uint8Array(12)); const inner = squeeze ? await through(b, new CompressionStream('gzip')) : b; const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(name) }, key, inner as Bytes)); const out = new Uint8Array(HEAD + body.length); out.set(MAGIC); out[4] = squeeze ? 1 : 0; out.set(salt, 5); out.set(iv, 21); out.set(body, HEAD); return out; },
    async open(b, name) { if (td.decode(b.slice(0, 4)) !== 'BFB1') throw new Error('This is not a BuildForge backup file'); let inner: Uint8Array; try { inner = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(21, 33) as Bytes, additionalData: te.encode(name) }, key, b.slice(HEAD) as Bytes)); } catch { throw new Error('The backup file could not be opened. It is damaged, or it was locked with a different backup password'); } return b[4] ? through(inner, new DecompressionStream('gzip')) : inner; } };
}
const base = (folder: string) => folder.split('/')[0]; const docKey = (folder: string, d: { path: string; keyId: string }) => `${base(folder)}/documents/${d.keyId}/${d.path}.bfb`;
const LOCKED = HEAD + 16;

/** Sends one file, reads it back, opens it and compares. Only then does it count. */
async function send(env: Env, lock: Lock, key: string, plain: Uint8Array, squeeze: boolean) { const sha = await sha256(plain); const shut = await lock.close(plain, key, squeeze); await env.store.put(key, shut); const back = await env.store.get(key); if (!back) throw new Error('A file was sent but could not be read back'); if ((await sha256(await lock.open(back, key))) !== sha) throw new Error('A file read back was not the same as the one sent'); return { sha, size: shut.length }; }

export type RunResult = { idle: true } | { id: string; more: true } | { id: string; ok: true } | { id: string; failed: string };
/** Takes the next waiting backup as far as it can in one go. */
export async function run(env: Env, want: { id?: string; org?: string } = {}): Promise<RunResult> {
  const t0 = Date.now(); let work = 0; const full = () => Date.now() - t0 > (env.ms ?? 80000) || work > (env.bytes ?? 8e6); let id = '';
  try {
    const b = await env.rpc('next', want); if (!b) return { idle: true }; id = b.id; const lock = await makeLock(env.password, b.org); const stop = async (lost = false) => { await env.rpc('pause', { id, lost }); return { id, more: true as const }; };
    for (const n of b.todo as number[]) { if (full()) return stop();
      const plain = te.encode(await env.rpc('part', { id, n })); const what = JSON.parse(td.decode(plain)); const key = `${b.folder}/data-${String(n).padStart(4, '0')}.bfb`; const r = await send(env, lock, key, plain, true); await env.rpc('part_done', { id, n, table: what.table, rows: what.rows.length, key, sha: r.sha, bytes: r.size }); work += plain.length; }
    const fresh: string[] = await env.rpc('new_files', { org: b.org, keyId: lock.id });
    for (const path of fresh) { if (full()) return stop(); let plain: Uint8Array; try { plain = await env.files.get(path); } catch { throw new Error(`The document ${path.split('/').pop()} could not be read`); } const r = await send(env, lock, docKey(b.folder, { path, keyId: lock.id }), plain, false); await env.rpc('file_done', { id, org: b.org, path, keyId: lock.id, sha: r.sha, bytes: plain.length }); work += plain.length / 3; }
    // documents copied on earlier nights must still be there, and whole
    const files: Doc[] = await env.rpc('files', { id }); const there = files.length ? await env.store.list(`${base(b.folder)}/documents/`) : new Map(); const lost = files.filter((f) => there.get(docKey(b.folder, f)) !== f.bytes + LOCKED); if (lost.length) { for (const f of lost) await env.rpc('file_lost', { org: b.org, path: f.path }); return stop(true); }
    if (files.length < b.counts.files) throw new Error('Some documents are missing from the copy');
    const now = await env.rpc('state', { id }); const m: Manifest = { app: 'BuildForge', version: 1, id, org: b.org, company: b.company, kind: b.kind, at: now.at, counts: now.counts, keyId: lock.id, parts: [...now.parts].sort((x: Part, y: Part) => x.key.localeCompare(y.key)), files }; const s = await send(env, lock, `${b.folder}/contents.bfb`, te.encode(JSON.stringify(m)), true);
    await env.rpc('finish', { id, keyId: lock.id, files: files.length, fileBytes: files.reduce((n, f) => n + f.bytes, 0), extra: s.size });
    try { await tidy(env, b.org, b.folder); } catch (e) { console.error('Old backups were not cleared:', (e as Error).message); }
    return { id, ok: true };
  } catch (e) { const why = (e as Error).message || 'Something went wrong'; if (!id) throw e; await env.rpc('fail', { id, why }); return { id, failed: why }; }
}
/** Lets go of copies older than the rules say. The database decides which, and never names the newest good one. */
async function tidy(env: Env, org: string, folder: string) {
  for (const o of (await env.rpc('old', { org })) as { id: string; folder: string }[]) { for (const k of (await env.store.list(o.folder + '/')).keys()) await env.store.del(k); await env.rpc('dropped', { id: o.id }); }
  for (const f of (await env.rpc('old_files', { org })) as Doc[]) { await env.store.del(docKey(folder, f)); await env.rpc('file_dropped', { org, path: f.path }); }
}

export async function readContents(env: Env, org: string, id: string): Promise<{ m: Manifest; lock: Lock; folder: string }> {
  const b = await env.rpc('get', { id, org }); const lock = await makeLock(env.password, org); if (b.key_id !== lock.id) throw new Error('This backup was locked with a different backup password. Put that password back first'); const key = `${b.folder}/contents.bfb`; const raw = await env.store.get(key); if (!raw) throw new Error('This backup is no longer in the outside storage'); const m = JSON.parse(td.decode(await lock.open(raw, key))) as Manifest; if (m.org !== org || m.id !== id) throw new Error('This backup belongs to something else'); return { m, lock, folder: b.folder };
}
async function fetchOne(env: Env, lock: Lock, key: string, sha: string) { const raw = await env.store.get(key); if (!raw) throw new Error('A file is missing from this backup'); const plain = await lock.open(raw, key); if ((await sha256(plain)) !== sha) throw new Error('A file in this backup is not what was saved'); return plain; }
/** One opened piece, for a download: a part of the records, or a document. */
export async function piece(env: Env, org: string, id: string, what: { part?: number; path?: string }) { const { m, lock, folder } = await readContents(env, org, id); if (what.path) { const d = m.files.find((f) => f.path === what.path); if (!d) throw new Error('That document is not in this backup'); const old = d.keyId === lock.id; if (!old) throw new Error('That document was locked with an older backup password'); return fetchOne(env, lock, docKey(folder, d), d.sha); } const p = m.parts[Number(what.part)]; if (!p) throw new Error('That part is not in this backup'); return fetchOne(env, lock, p.key, p.sha); }

export type RestoreResult = { more: true; at: number; say: string } | { done: true; counts: Record<string, number>; from: Record<string, number>; files: number };
/** Puts a backup back. Documents first, then every record in one step that either all happens or does not happen at all. */
export async function restore(env: Env, x: { org: string; id: string; by: string; at?: number }): Promise<RestoreResult> {
  const t0 = Date.now(); let work = 0; const full = () => Date.now() - t0 > (env.ms ?? 60000) || work > (env.bytes ?? 8e6); const { m, lock, folder } = await readContents(env, x.org, x.id); let at = x.at ?? 0;
  if (!at) { const gone = new Set<string>(await env.rpc('missing_files', { org: x.org, paths: m.files.map((f) => f.path) })); for (const d of m.files.filter((f) => gone.has(f.path))) { if (full()) return { more: true, at: 0, say: 'Putting documents back' }; const plain = await fetchOne(env, lock, docKey(folder, d), d.sha); await env.files.put(d.path, plain); work += plain.length / 3; } }
  for (; at < m.parts.length; at++) { if (full()) return { more: true, at, say: 'Reading the backup' }; const p = m.parts[at]; const plain = await fetchOne(env, lock, p.key, p.sha); await env.rpc('load', { id: x.id, n: at + 1, body: td.decode(plain) }); work += plain.length; }
  const counts = await env.rpc('restore', { id: x.id, by: x.by }); return { done: true, counts, from: m.counts, files: m.files.length };
}

export interface Worry { org: string; company: string; lastOk?: string; why?: string; to: string[] }
export const worryText = (w: Worry) => ({ subject: w.why ? `BuildForge backup failed: ${w.company}` : `No BuildForge backup in the last 24 hours: ${w.company}`, text: `${w.why ? `The last backup of ${w.company} did not work.\n\nReason: ${w.why}` : `${w.company} has not been backed up in the last 24 hours.`}\n\nLast good backup: ${w.lastOk ? w.lastOk + ' (Harare time)' : 'none yet'}\n\nOpen BuildForge, go to Backups and press "Back up now". Your records in BuildForge itself are not affected.` });
