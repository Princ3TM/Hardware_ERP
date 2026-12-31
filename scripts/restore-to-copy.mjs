// Puts a downloaded BuildForge backup into a different, empty database: to test a backup, or to start again if the whole Supabase project is lost.
//   node scripts/restore-to-copy.mjs backup.zip postgres://...            (records)
//   with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set, the documents go back as well
// The database must already have every file in supabase/migrations. It refuses a database that already holds the company.
import pg from 'pg'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
export async function copyInto(q, m, part) { // q = run SQL, m = what is in the backup, part(i) = the text of one part
  const first = JSON.parse(await part(m.parts.findIndex((p) => p.table === 'orgs'))).rows[0]; if ((await q('select 1 from app.orgs where id = $1', [m.org])).rows.length) throw new Error('This database already holds that company. Use an empty one');
  await q('begin'); try {
    await q('insert into app.orgs (id, name, data) values ($1, $2, $3)', [m.org, first.name, JSON.stringify(first.data)]);
    await q("insert into app.backups (id, org, kind, state, at, done_at, folder, counts, parts) values ($1, $2, $3, 'ok', $4, now(), 'from-a-download', $5, '[]')", [m.id, m.org, m.kind, m.at, JSON.stringify(m.counts)]);
    for (let i = 0; i < m.parts.length; i++) await q("insert into app.backup_parts values ($1, 'in', $2, $3)", [m.id, i + 1, await part(i)]);
    const r = (await q("select app.backup_restore($1, 'Copy') r", [m.id])).rows[0].r;
    await q("update app.members set active = true where org = $1 and role = 'owner'", [m.org]); // the owner signs up with the same email and is asked to join
    await q('update app.backups set gone_at = now() where id = $1', [m.id]); await q('commit'); return r;
  } catch (e) { await q('rollback'); throw e; } }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { unzipSync, strFromU8 } = await import('fflate'); const [zip, url] = process.argv.slice(2); if (!zip || !url) { console.log('node scripts/restore-to-copy.mjs backup.zip postgres://...'); process.exit(1); }
  const z = unzipSync(fs.readFileSync(zip)); const m = JSON.parse(strFromU8(z['contents.json'])); const db = new pg.Client({ connectionString: url }); await db.connect(); const r = await copyInto((s, v) => db.query(s, v), m, async (i) => strFromU8(z[`records/${String(i + 1).padStart(4, '0')}-${m.parts[i].table}.json`])); await db.end();
  let bad = 0; for (const k of Object.keys(m.counts)) { const same = k === 'files' || k === 'activity' || k === 'recs' || String(m.counts[k]) === String(r[k]); if (!same) bad++; console.log(same ? 'same ' : 'DIFF ', k, m.counts[k], r[k]); }
  if (process.env.SUPABASE_URL) { const { createClient } = await import('@supabase/supabase-js'); const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY); let n = 0; for (const f of m.files) { const e = (await sb.storage.from('proofs').upload(f.path, z['documents/' + f.path.split('/').slice(1).join('/')], { upsert: true, contentType: { pdf: 'application/pdf', png: 'image/png', webp: 'image/webp' }[f.path.split('.').pop()] || 'image/jpeg' })).error; if (e) console.log('document not put back:', f.path, e.message); else n++; } console.log(n, 'of', m.files.length, 'documents put back'); }
  process.exit(bad ? 1 : 0);
}
