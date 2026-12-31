// A practice company inside this browser: the same database rules as the real one, with made-up people and figures. Nothing leaves the device.
import { PGlite } from '@electric-sql/pglite';
import shim from '../../scripts/shim.sql?raw';
import { RuleError, type Person } from './db';
import { piece, readContents, restore, run as runBackup, type Env } from '../../supabase/functions/backup/engine';

const files = import.meta.glob('../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sql = Object.keys(files).sort().map((k) => files[k]);
const version = [shim, ...sql, 'v3'].join('').split('').reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) | 0, 7).toString(36).replace('-', 'n');
const NAME = 'buildforge-practice-' + version;
const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
export const PEOPLE = [
  { id: uid(1), name: 'Tapiwa', role: 'Owner', login: 'owner@practice.shop' }, { id: uid(2), name: 'Chipo', role: 'Branch manager', login: '0772000002' },
  { id: uid(3), name: 'Rudo', role: 'Till operator', login: '0772000003' }, { id: uid(4), name: 'Farai', role: 'Accountant', login: '0772000004' },
];
let db: PGlite; let who = ''; const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* fine */ } }, del: (k: string) => { try { localStorage.removeItem(k); } catch { /* fine */ } } };
export const me = () => who;
export const become = (id: string) => { who = id; ls.set('bf-practice-who', id); };

async function as(id: string, fn: string, p: Record<string, unknown>) {
  try {
    return await db.transaction(async (t) => { await t.query("select set_config('request.uid', $1, true)", [id]); await t.exec('set local role authenticated'); return (await t.query<{ r: any }>('select public.bf($1, $2) r', [fn, JSON.stringify(p)])).rows[0].r; });
  } catch (e) { const x = e as Error & { code?: string; detail?: string }; let d: unknown = x.detail; try { d = JSON.parse(x.detail || 'null'); } catch { /* text */ } throw new RuleError(x.message, x.code || '', d); }
}
let ticked = 0; // the real system's clock looks every five minutes. Here it looks every half minute while the page is open
export const run = async (fn: string, p: Record<string, unknown>) => { if (fn === 'sync' && Date.now() - ticked > 30000) { ticked = Date.now(); await db.exec('select app.report_tick()').catch(() => 0); } return as(who, fn, p); };
const svc = async (fn: string, p: unknown) => (await db.query<{ r: any }>('select public.bf_staff($1,$2) r', [fn, JSON.stringify(p)])).rows[0].r;

export async function current(): Promise<Person | null> { if (!who) return null; const r = (await db.query<{ email: string }>('select email from auth.users where id=$1', [who])).rows[0]; return r ? { id: who, name: '', email: r.email } : null; }
export async function signIn(id: string, password: string) {
  let mail = id.trim().toLowerCase(); if (!mail.includes('@')) { const f = await svc('login', { mobile: id }); if (f.why) throw new Error(f.why); mail = f.email; }
  const r = (await db.query<{ id: string }>('select id from auth.users where email=$1 and encrypted_password=$2', [mail, password])).rows[0]; if (!mail.includes('@') || !r) { const u = (await db.query<{ id: string }>('select id from auth.users where email=$1', [mail])).rows[0]; if (u && !id.includes('@')) await svc('login_result', { userId: u.id, ok: false }); throw new Error('The login or password is not right'); }
  become(r.id);
}
export const signOut = () => { who = ''; ls.set('bf-practice-who', ''); };
export async function changePassword(p: string) { await db.query('update auth.users set encrypted_password=$2 where id=$1', [who, p]); }
export async function staff(action: string, b: any): Promise<any> {
  if (action === 'login') return signIn(b.mobile, b.password); const ask = (fn: string, p: any) => as(who, fn, { org: b.org, ...p }); if (action !== 'move_email' && (b.password || '').length < 8) throw new Error('Use at least 8 letters or numbers');
  if (action === 'add') { const { password, ...person } = b; const r = await ask('user_add', person); if (r.invited) return { invited: true }; const id = crypto.randomUUID(); await db.query('insert into auth.users (id,email,encrypted_password) values ($1,$2,$3)', [id, r.loginEmail, password]); await svc('link', { memberId: r.memberId, userId: id }); return { added: true }; }
  if (action === 'reset') { const r = await ask('user_reset_check', { id: b.id }); await db.query('update auth.users set encrypted_password=$2 where id=$1', [r.userId, b.password]); await svc('temp', { memberId: r.memberId, by: PEOPLE.find((x) => x.id === who)?.name }); return { reset: true }; }
  if (action === 'move_email') { const r = await ask('user_save', b); if (r.moveEmail) { await db.query('update auth.users set email=$2 where id=$1', [r.moveEmail.userId, r.moveEmail.email]); await svc('moved', r.moveEmail); } return {}; }
}
/** the real backup code, with a table in this browser standing in for the outside storage */
export async function backups(action: string, b: any): Promise<any> {
  const may = await as(who, 'backup_may', { org: b.org }); type B = { bytes: Uint8Array<ArrayBuffer> }; const kinds: Record<string, string> = { png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
  const env: Env = { password: 'practice company only', rpc: async (fn, p = {}) => (await db.query<{ r: any }>('select public.bf_backup($1,$2) r', [fn, JSON.stringify(p)])).rows[0].r,
    store: { async put(k, x) { await db.query('insert into public.practice_outside values ($1,$2) on conflict (key) do update set bytes = excluded.bytes', [k, x]); }, async get(k) { return (await db.query<B>('select bytes from public.practice_outside where key=$1', [k])).rows[0]?.bytes ?? null; }, async del(k) { await db.query('delete from public.practice_outside where key=$1', [k]); }, async list(p) { return new Map((await db.query<{ key: string; n: number }>('select key, length(bytes) n from public.practice_outside where starts_with(key, $1)', [p])).rows.map((r) => [r.key, r.n])); } },
    files: { async get(p) { const r = (await db.query<B>('select bytes from public.practice_files where path=$1', [p])).rows[0]; if (!r) throw new Error('not read'); return r.bytes; }, async put(p, x) { await db.query('insert into public.practice_files values ($1,$2,$3) on conflict do nothing', [p, kinds[p.split('.').pop()!] || 'image/jpeg', x]); await db.query("insert into storage.objects (bucket_id, name) values ('proofs', $1) on conflict do nothing", [p]); } } };
  if (action === 'status') return { storage: true, mail: false, missing: [] }; if (action === 'test_mail') throw new Error('The practice company does not send emails');
  if (action === 'run') return runBackup(env, { id: b.id, org: b.org }); if (action === 'contents') return (await readContents(env, b.org, b.id)).m; if (action === 'piece') return piece(env, b.org, b.id, { part: b.part, path: b.path });
  if (action === 'restore') { if (b.typed !== 'RESTORE') throw new Error('Type RESTORE to go on'); return restore(env, { org: b.org, id: b.id, by: may.name, at: Number(b.at) || 0 }); }
}
export async function putFile(path: string, blob: Blob) { const bytes = new Uint8Array(await blob.arrayBuffer()); await db.transaction(async (t) => { await t.query("select set_config('request.uid', $1, true)", [who]); await t.query('insert into public.practice_files values ($1,$2,$3)', [path, blob.type, bytes]); await t.exec('set local role authenticated'); await t.query("insert into storage.objects (bucket_id, name, owner) values ('proofs', $1, $2)", [path, who]); }); }
export async function dropFile(path: string) { await db.query('delete from public.practice_files where path=$1', [path]); await db.query('delete from storage.objects where name=$1', [path]); }
export async function fileUrl(path: string) { const ok = await db.transaction(async (t) => { await t.query("select set_config('request.uid', $1, true)", [who]); await t.exec('set local role authenticated'); return (await t.query('select 1 from storage.objects where name=$1', [path])).rows.length; }); const r = ok ? (await db.query<{ mime: string; bytes: Uint8Array<ArrayBuffer> }>('select mime, bytes from public.practice_files where path=$1', [path])).rows[0] : null; if (!r) throw new Error('The file could not be opened'); return URL.createObjectURL(new Blob([r.bytes], { type: r.mime })); }

const part = async (n: string) => { const r = await fetch(new URL(n, document.baseURI)); if (!r.ok) throw new Error('A part of the practice company did not load. Refresh the page'); return r.arrayBuffer(); };
async function start(dir: string, from?: Blob) {
  const [w, i, d] = await Promise.all(['pg/pglite.wasm', 'pg/initdb.wasm', 'pg/pglite-data.wasm'].map(part));
  const x = new PGlite(dir, { pgliteWasmModule: await WebAssembly.compile(w), initdbWasmModule: await WebAssembly.compile(i), fsBundle: new Blob([d]), loadDataDir: from } as any); await x.waitReady; return x;
}
const wipe = async () => { for (const n of [NAME, '/pglite/' + NAME, 'buildforge-practice-device']) await new Promise((ok) => { const r = indexedDB.deleteDatabase(n); r.onsuccess = r.onerror = r.onblocked = () => ok(0); }).catch(() => 0); };
export async function boot(say: (t: string) => void) {
  say('Opening the practice company'); who = ls.get('bf-practice-who') ?? uid(1);
  if (ls.get('bf-practice-made') === NAME) try { db = await start('idb://' + NAME); if ((await db.query<{ r: string }>("select to_regclass('public.practice_ready') r")).rows[0].r) return; await db.close(); } catch { /* build it again */ }
  await wipe(); who = uid(1); say('Setting up the books'); db = await start('memory://'); await db.exec(shim); for (const s of sql) await db.exec(s); await db.exec('create table public.practice_files (path text primary key, mime text, bytes bytea); create table public.practice_outside (key text primary key, bytes bytea)');
  say('Adding made-up sales'); await sample(); await db.exec('create table public.practice_ready ()'); say('Nearly ready');
  try { const copy = await db.dumpDataDir('none'); const kept = await start('idb://' + NAME, copy as Blob); await db.close(); db = kept; ls.set('bf-practice-made', NAME); } catch { /* this browser cannot keep it: practise in memory */ }
}
export async function reset() { await db.close().catch(() => 0); await wipe(); ls.del('bf-practice-who'); ls.del('bf-practice-made'); location.reload(); }

async function sample() {
  const [O, M, C, A] = PEOPLE.map((p) => p.id); const H = 3600e3, now = Date.now(); const day = (n: number) => new Date(now - n * 24 * H + 2 * H).toISOString().slice(0, 10);
  const user = (id: string, mail: string) => db.query('insert into auth.users (id,email,encrypted_password) values ($1,$2,$3)', [id, mail, 'practice1']); await user(O, 'owner@practice.shop');
  const org = (await as(O, 'create_company', { name: 'Princemart Hardware', yourName: 'Tapiwa', address: 'Macheke, Zimbabwe', branches: ['Main Yard', 'Depot'] })).id; const o = (fn: string, p: any = {}) => as(O, fn, { org, ...p });
  for (const [id, name, mobile, role] of [[M, 'Chipo', '0772000002', 'manager'], [C, 'Rudo', '0772000003', 'cashier'], [A, 'Farai', '0772000004', 'accountant']]) { const r = await o('user_add', { name, mobile, role }); await user(id, r.loginEmail); await svc('link', { memberId: r.memberId, userId: id }); }
  await db.exec('update app.members set temp_hash = null, temp_until = null'); await o('rate', { code: 'ZWG', rate: 26 }); await o('currency', { code: 'ZAR', name: 'Rand', symbol: 'R', rate: 17.8 }); await o('pin', { pin: '7391' }); await as(M, 'pin', { org, pin: '8351' });
  await o('settings', { set: { bankAccounts: [{ bank: 'Sample Bank', name: 'Princemart Hardware', number: '000 000 000', branch: 'Sample branch', currency: 'USD' }], returnsPolicy: 'Goods come back within 7 days with this receipt.', receiptFooter: 'Thank you for building with us' } });
  await o('money', { accountName: 'Sample Bank US$', accountType: 'Bank', currency: 'USD', openingBalance: 4200 });
  const G: [string, string, string, string, number, number, number, number][] = [['Cement 42.5N, 50 kg', 'PM-0001', 'Cement & Aggregates', 'bag', 12, 10.8, 190, 40], ['River sand', 'PM-0002', 'Cement & Aggregates', 'm³', 18, 11, 24, 6], ['19 mm stone', 'PM-0003', 'Cement & Aggregates', 'm³', 30, 21, 16, 5], ['Common bricks', 'PM-0004', 'Cement & Aggregates', 'each', 0.12, 0.08, 9000, 2000], ['Brickforce 75 mm x 20 m', 'PM-0005', 'Steel & Rebar', 'roll', 2.5, 1.6, 60, 15], ['Deformed bar Y10, 6 m', 'PM-0006', 'Steel & Rebar', 'length', 5.5, 4.1, 80, 20], ['Reinforcement tying wire', 'PM-0448', 'Steel & Rebar', 'roll', 2, 1.2, 45, 10], ['IBR sheet 0.4 mm', 'PM-0007', 'Timber & Roofing', 'm', 6.5, 4.9, 220, 60], ['IBR roof nails', 'PM-0310', 'Timber & Roofing', 'kg', 4, 1.9, 20, 5], ['Concrete nails 3", 1 kg', 'PM-0188', 'Hardware & Tools', 'pack', 4.5, 2.2, 3, 4], ['Self drill screw 6.3 x 25', 'PM-0471', 'Hardware & Tools', 'box', 6, 3.1, 11, 3], ['PVC solvent cement 250 g', 'PM-0432', 'Plumbing & Drainage', 'tin', 5, 2.6, 14, 4], ['PVA paint white, 20 L', 'PM-0008', 'Paint & Finishes', 'each', 32, 24, 9, 3], ['13 W bulb, pin', 'PM-0016', 'Electrical & Lighting', 'each', 1, 0.5, 60, 12]];
  const it: { id: string; price: number }[] = []; for (const g of G) it.push({ id: (await o('product', { name: g[0], sku: g[1], category: g[2], unit: g[3], sellingPrice: g[4], costPrice: g[5], reorderLevel: g[7], supplierName: g[2].startsWith('Cement') ? 'PPC Harare' : 'Harare Wholesalers', branchStock: { 'Main Yard': g[6] } })).id, price: g[4] });
  await o('product', { name: 'Delivery in town', sku: 'DEL-1', category: 'Delivery & packaging', unit: 'trip', kind: 'service', openPrice: true, sellingPrice: 15 }); await o('product', { name: 'Pallet deposit', sku: 'PAL-1', category: 'Delivery & packaging', unit: 'pallet', kind: 'deposit', sellingPrice: 10 });
  const cust = (await o('contractor', { companyName: 'Builder A', contactPerson: 'Mr A', phone: '0772 100 200', activeSite: 'Macheke clinic', creditLimit: 800, paymentTermsDays: 30 })).id; const farm = (await o('contractor', { companyName: 'Farm B', contactPerson: 'Mrs B', phone: '0772 300 400', activeSite: 'Farm B', creditLimit: 500, paymentTermsDays: 14 })).id; await o('supplier', { name: 'PPC Harare', category: 'Cement & Aggregates', phone: '0242 000 000', leadTimeDays: 2 });
  const sell = (u: string, ago: number, L: [number, number][], pay: string, more: any = {}) => { const t = L.reduce((s, [i, q]) => s + Math.round(it[i].price * q * 100) / 100, 0); return as(u, 'sale', { org, offline: true, at: new Date(now - ago).toISOString(), items: L.map(([i, qty]) => ({ productId: it[i].id, qty })), payments: more.onCredit ? [] : [{ method: pay, amount: pay === 'Cash (ZWG)' ? +(t * 26).toFixed(2) : +t.toFixed(2) }], ...more }); };
  for (let d = 12; d >= 1; d--) { await sell(C, d * 24 * H, [[0, 3 + (d % 4)], [6, 2]], 'Cash (USD)'); await sell(C, d * 24 * H - 2 * H, [[7, 6 + d], [8, 1.5]], d % 3 ? 'EcoCash / Mobile' : 'Cash (ZWG)'); if (d % 4 === 0) await sell(M, d * 24 * H - 3 * H, [[3, 500], [0, 8], [4, 4]], 'Bank Transfer'); }
  await sell(M, 20 * 24 * H, [[0, 20], [5, 10]], '', { onCredit: true, contractorId: cust, source: 'invoice' }); await sell(M, 25 * 24 * H, [[7, 12]], '', { onCredit: true, contractorId: farm, source: 'invoice' }); await db.exec("update app.recs set data = data - 'offline' - 'flags' where kind = 'sale'");
  const po = await o('po', { supplierName: 'PPC Harare', branch: 'Main Yard', items: [{ productId: it[0].id, qty: 100, unitCost: 10.8 }] }); await o('po_receive', { id: po.id }); await o('bill', { poId: po.id, reference: 'PPC-1042' }); await o('po', { supplierName: 'Harare Wholesalers', branch: 'Main Yard', items: [{ productId: it[9].id, qty: 20, unitCost: 2.2 }, { productId: it[10].id, qty: 10, unitCost: 3.1 }] });
  await o('expense', { date: day(5), category: 'Shop Rent & Rates', description: 'Shop rent', paidFrom: 'Sample Bank US$', amount: 200 }); await o('expense', { date: day(2), category: 'Delivery Diesel & Fleet', description: 'Fuel for deliveries', paidFrom: 'Sample Bank US$', amount: 45 });
  await o('document', { docType: 'quotation', customerName: 'Farm B', branch: 'Main Yard', siteAddress: 'Farm B', items: [{ productId: it[0].id, qty: 40, discountPct: 3 }, { productId: it[3].id, qty: 3000 }] });
  const it2 = async (i: number, more: any) => o('product', { id: it[i].id, name: G[i][0], sku: G[i][1], category: G[i][2], unit: G[i][3], sellingPrice: G[i][4], reorderLevel: G[i][7], ...more }); await it2(0, { tradePrice: 11.6, bulkPrice: 11.4, bulkQty: 100, hsCode: '25232900' }); await it2(5, { tradePrice: 5.1 }); await it2(3, { bulkPrice: 0.11, bulkQty: 5000 }); await o('contractor', { id: cust, companyName: 'Builder A', contactPerson: 'Mr A', phone: '0772 100 200', activeSite: 'Macheke clinic', creditLimit: 800, paymentTermsDays: 30, priceTier: 'trade' });
  await o('product', { name: 'Slab starter kit', sku: 'KIT-1', category: 'Kits', unit: 'kit', kind: 'kit', sellingPrice: 150, parts: [{ productId: it[0].id, qty: 10 }, { productId: it[5].id, qty: 6 }, { productId: it[6].id, qty: 1 }] }); const bld = (await o('builder', { name: 'Builder Tino', phone: '0772 555 000', ratePct: 2 })).id;
  await o('sale', { source: 'till', branch: 'Main Yard', customerName: 'Mrs Moyo', customerPhone: '+44 7000 000000', ownerPhone: '+44 7000 000000', collectLater: true, builderId: bld, items: [{ productId: it[0].id, qty: 30 }, { productId: it[4].id, qty: 6 }], payments: [{ method: 'Bank Transfer', amount: 375 }] });
  await o('layby', { branch: 'Main Yard', customerName: 'Mr Ncube', customerPhone: '0772 444 000', items: [{ productId: it[7].id, qty: 40 }], method: 'EcoCash / Mobile', amount: 80 });
  const people = (await o('report_people')) as { id: string; name: string }[]; const mine = people.filter((x) => x.name === 'Tapiwa').map((x) => x.id); await o('report_plan', { name: 'Daily report', size: 'executive', freq: 'daily', at: '18:00', days: [1, 2, 3, 4, 5, 6], channels: ['email', 'app'], people: mine }); await o('report_plan', { name: 'Low stock', size: 'stock', freq: 'now', channels: ['app'], people: mine });
  await o('employee', { employeeCode: 'EMP-001', fullName: 'Rudo M', position: 'Till operator', branch: 'Main Yard', basicSalary: 280, allowances: 40 }); await o('employee', { employeeCode: 'EMP-002', fullName: 'Simba K', position: 'Yard hand', branch: 'Main Yard', basicSalary: 220, allowances: 30 });
}
