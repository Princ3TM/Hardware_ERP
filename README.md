# BuildForge

Accounts, stock, till, buying, payroll and estimating for hardware shops. One system, many companies, each kept apart.

- Screens: React and TypeScript in `src/`
- Rules and money: PostgreSQL in `supabase/migrations/`. Screens only ask; the database decides. The browser cannot reach any table, only `public.bf`
- Logins, password resets and mobile sign-in: `supabase/functions/staff`

## Two builds from the same code

| | Command | Result |
|---|---|---|
| Practice company, made-up data, in the browser | `npm run build` with no `.env` | `dist-practice/` |
| The real system | copy `.env.example` to `.env`, then `npm run build` | `dist/` |

## Checks

`npm run typecheck` and `npm run test:db` (needs PostgreSQL 16 or later on the computer; uses a throwaway database).

## Going live

1. Make a Supabase project. Nothing else should share it.
2. `supabase link`, then `supabase db push`. This runs the files in `supabase/migrations/` in order. Or paste `buildforge-database.sql` into the project's SQL Editor and press Run: it is the same files in one, and it marks them as done.
3. `supabase functions deploy staff`. The function checks each request itself; people signing in with a mobile number have no session yet.
4. Authentication settings: Site URL = the web address; add it to the redirect list; password length 8; set up an email service (SMTP) so "Forgot password" emails arrive.
5. Fill `.env`, run `npm run build`, and put `dist/` on the web host. It must be HTTPS.
6. Open it, choose "Start a new company", and create the owner's login. Then switch off new sign-ups under Authentication if nobody else should start a company.
7. Settings: rates, VAT, payroll rates, logo, bank details, branches. Then Import Data: items, customers, suppliers.
8. Banking: enter each account's opening balance. Reports and Books, Books check: everything must be green.

Never change a migration that has been pushed. Add a new file.

Fiscal receipts (ZIMRA) are not connected.

## Backups
- `supabase/migrations/20261231185610_backups.sql` holds the rules; `supabase/functions/backup` does the work (`engine.ts` is shared by the server, the practice company and the tests). The database's own clock wakes it every five minutes and starts the night run at 23:00 Harare time.
- Settings to add in Supabase, Edge Functions, Secrets: `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `BACKUP_PASSWORD` (16 letters or more, and keep your own copy), `RESEND_API_KEY`. Optional: `WARN_EMAIL`, `RESEND_FROM`.
- On a new project, also run: `insert into app.sys values ('functions_url', 'https://YOUR-PROJECT.supabase.co/functions/v1');`
- `node scripts/restore-to-copy.mjs backup.zip postgres://...` puts a downloaded backup into a separate, empty database.
