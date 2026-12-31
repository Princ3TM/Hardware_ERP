// Selling without internet. What the till does is written to this device first, then sent in order.
// Each action has its own number, and the database never does the same number twice, so sending again is always safe.
import { call, isOnline, NetError, PRACTICE, SignedOut, watchNet } from './db';

export interface Waiting { id: string; org: string; user: string; fn: string; p: Record<string, any>; at: string; problem?: string; show?: any }
const NAME = PRACTICE ? 'buildforge-practice-device' : 'buildforge-device';
let opening: Promise<IDBDatabase | null> | null = null;
const mem = { ops: new Map<string, Waiting>(), kv: new Map<string, unknown>() };
const open = () => (opening ??= new Promise((ok) => {
  try {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('ops', { keyPath: 'id' }); r.result.createObjectStore('kv'); };
    r.onsuccess = () => { ok(r.result); navigator.storage?.persist?.().catch(() => 0); };
    r.onerror = r.onblocked = () => ok(null);
  } catch { ok(null); }
}));
async function run<T>(store: 'ops' | 'kv', mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const d = await open(); if (!d) return undefined;
  return new Promise((ok, bad) => { const t = d.transaction(store, mode); const r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => bad(t.error); });
}
export const keep = async (k: string, v: unknown) => { mem.kv.set(k, v); await run('kv', 'readwrite', (s) => s.put(v, k)).catch(() => 0); };
export const recall = async <T,>(k: string): Promise<T | undefined> => ((await run('kv', 'readonly', (s) => s.get(k)).catch(() => undefined)) as T | undefined) ?? (mem.kv.get(k) as T | undefined);
export const forget = async (k: string) => { mem.kv.delete(k); await run('kv', 'readwrite', (s) => s.delete(k)).catch(() => 0); };

const all = async () => ((await run<Waiting[]>('ops', 'readonly', (s) => s.getAll())) ?? [...mem.ops.values()]).sort((a, b) => a.at.localeCompare(b.at));
const save = async (o: Waiting) => { if (await open()) await run('ops', 'readwrite', (s) => s.put(o)); else mem.ops.set(o.id, o); };
const drop = async (id: string) => { mem.ops.delete(id); await run('ops', 'readwrite', (s) => s.delete(id)); };
export const discard = async (id: string) => { await drop(id); tell(); };
const seen = new Set<() => void>(); const tell = () => seen.forEach((f) => f());
export const watchQueue = (f: () => void) => { seen.add(f); return () => { seen.delete(f); }; };
export const waiting = async (org: string, user: string) => (await all()).filter((o) => o.org === org && o.user === user);
export const waitingForOthers = async (user: string) => (await all()).filter((o) => o.user !== user).length;

let last = 0;
/** does it now if there is internet, or keeps it to send later */
export async function submit(user: string, fn: string, p: Record<string, any>, show?: any): Promise<{ sent: boolean; result?: any }> {
  const t = Math.max(Date.now(), last + 1); last = t; const at = new Date(t).toISOString();
  const body = { clientId: crypto.randomUUID(), ...p, at }; const op: Waiting = { id: body.clientId, org: p.org, user, fn, p: body, at, show };
  if (isOnline() && !(await waiting(p.org, user)).length) {
    await save(op); // kept first: if the page dies half way, it goes again later under the same number
    try { const result = await call(fn, body); await drop(op.id); return { sent: true, result }; } catch (e) { if (!(e instanceof NetError || e instanceof SignedOut)) { await drop(op.id); throw e; } }
  }
  op.p = { ...body, offline: true }; await save(op); tell(); void flush(p.org, user); return { sent: false };
}
let busy: Promise<void> | null = null;
/** sends everything that is waiting, oldest first */
export function flush(org: string, user: string, retry = false): Promise<void> {
  return (busy ??= (async () => {
    const go = async () => {
      for (const o of await waiting(org, user)) {
        if (o.problem && !retry) continue; if (!isOnline()) return;
        try { await call(o.fn, { ...o.p, offline: true }); await drop(o.id); tell(); } catch (e) { if (e instanceof NetError || e instanceof SignedOut) return; await save({ ...o, problem: (e as Error).message }); tell(); }
      }
    };
    if (navigator.locks) await navigator.locks.request(NAME + '-send', go); else await go();
  })().finally(() => { busy = null; }));
}
export const onNet = watchNet;
