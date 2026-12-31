-- BuildForge: companies, people, roles, stock and the ledger.
-- Nothing in schema "app" can be reached from outside. The app has one door, public.bf(), which checks who is asking and what they may do.
create schema if not exists app;
revoke all on schema app from public;
alter default privileges in schema app revoke execute on functions from public;

create table app.orgs (
  id uuid primary key default gen_random_uuid(), name text not null check (length(trim(name)) between 2 and 120),
  data jsonb not null default '{}', texts jsonb not null default '{}', lock_date date, rev bigint not null default 1,
  created_by uuid, created_at timestamptz not null default now());

create table app.people (user_id uuid primary key, name text, mobile text unique, login_fails int not null default 0, locked_until timestamptz);

create table app.roles (
  org uuid not null references app.orgs on delete cascade, key text not null, name text not null, perms text[] not null default '{}',
  max_discount numeric(5,2) not null default 0 check (max_discount between 0 and 100), built_in boolean not null default false, primary key (org, key));

create table app.members (
  id uuid primary key default gen_random_uuid(), org uuid not null references app.orgs on delete cascade, user_id uuid,
  name text not null check (length(trim(name)) between 1 and 80), email text, mobile text, role text not null,
  extra text[] not null default '{}', blocked text[] not null default '{}', active boolean not null default true,
  managed boolean not null default false, temp_hash text, temp_until timestamptz, pin_hash text, pin_fails int not null default 0, pin_locked_until timestamptz,
  last_seen timestamptz, created_at timestamptz not null default now(), foreign key (org, role) references app.roles (org, key), check (email is not null or mobile is not null));
create unique index members_email on app.members (org, lower(email)) where email is not null;
create unique index members_mobile on app.members (org, mobile) where mobile is not null;
create unique index members_user on app.members (org, user_id) where user_id is not null;
create index members_by_user on app.members (user_id);

create table app.perms (key text primary key, grp text not null, label text not null, hint text, sort int not null);
create table app.fns (name text primary key, perms text[] not null default '{}', writes boolean not null default true); -- perms: any one of these is enough; empty: every member

create table app.seqs (org uuid not null references app.orgs on delete cascade, key text not null, n bigint not null, primary key (org, key));
create table app.rates (id bigint generated always as identity primary key, org uuid not null references app.orgs on delete cascade, code text not null check (code ~ '^[A-Z]{3}$' and code <> 'USD'), rate numeric(18,6) not null check (rate > 0), at timestamptz not null default now(), by_name text);
create index on app.rates (org, code, at desc);

create table app.accounts (org uuid not null references app.orgs on delete cascade, code text not null check (code ~ '^[0-9]{4}$'), id uuid not null default gen_random_uuid(), name text not null, type text not null check (type in ('asset','liability','equity','income','expense')),
  description text, active boolean not null default true, built_in boolean not null default false, rev bigint not null default 1, primary key (org, code), unique (org, name));

create table app.products (
  id uuid primary key default gen_random_uuid(), org uuid not null references app.orgs on delete cascade, sku text not null, barcode text, name text not null check (length(trim(name)) between 1 and 160),
  category text not null default 'Hardware & Tools', unit text not null default 'each', kind text not null default 'stock' check (kind in ('stock','service','deposit','kit')),
  price numeric(14,2) not null default 0 check (price >= 0), cost numeric(16,6) not null default 0 check (cost >= 0), qty numeric(16,3) not null default 0, value numeric(16,2) not null default 0,
  reorder numeric(14,3) not null default 0, data jsonb not null default '{}', gone boolean not null default false, rev bigint not null default 1, updated_at timestamptz not null default now());
create unique index products_sku on app.products (org, upper(sku)) where not gone;
create unique index products_barcode on app.products (org, barcode) where not gone and barcode is not null;
create index products_rev on app.products (org, rev);
create table app.stock (org uuid not null, product uuid not null references app.products, branch text not null, qty numeric(16,3) not null default 0, primary key (product, branch));
create table app.holds (src uuid not null, org uuid not null references app.orgs on delete cascade, product uuid not null references app.products, branch text not null, qty numeric(16,3) not null check (qty > 0), primary key (src, product)); -- promised to a customer: paid for but not collected, or on a lay-by
create index on app.holds (product);
create table app.moves (id bigint generated always as identity primary key, org uuid not null references app.orgs on delete cascade, product uuid not null references app.products, branch text not null, qty numeric(16,3) not null, value numeric(16,2) not null,
  kind text not null, src uuid, date date not null, at timestamptz not null default now(), by_name text);
create index on app.moves (org, product, at);

create table app.money (
  id uuid primary key default gen_random_uuid(), org uuid not null references app.orgs on delete cascade, name text not null, type text not null check (type in ('Cash Till','Bank','Mobile Money')), currency text not null check (currency ~ '^[A-Z]{3}$'),
  purpose text not null default 'own', branch text, number text, active boolean not null default true, opening numeric(16,2) not null default 0, bal numeric(16,2) not null default 0, bal_usd numeric(16,2) not null default 0, rev bigint not null default 1, unique (org, name));
create unique index money_purpose on app.money (org, purpose, coalesce(branch, ''), currency) where purpose <> 'own';

-- every other kind of record: sales, bills, orders, shifts, people on the payroll and so on. Written only by the rules below.
create table app.recs (
  id uuid primary key default gen_random_uuid(), org uuid not null references app.orgs on delete cascade, kind text not null, no text, date date not null, party uuid, status text, member uuid, data jsonb not null,
  gone boolean not null default false, rev bigint not null, created_at timestamptz not null default now());
create unique index recs_no on app.recs (org, kind, no) where no is not null and not gone;
create index recs_rev on app.recs (org, rev);
create index recs_kind on app.recs (org, kind, date desc);
create index recs_party on app.recs (org, party) where party is not null;

create table app.gl (
  id bigint generated always as identity primary key, org uuid not null references app.orgs on delete cascade, entry uuid not null, date date not null, account text not null, debit numeric(16,2) not null default 0 check (debit >= 0), credit numeric(16,2) not null default 0 check (credit >= 0),
  party uuid, money uuid references app.money, amt numeric(16,2), shift uuid, branch text, src_kind text not null, src uuid, memo text, by_name text, at timestamptz not null default now(),
  foreign key (org, account) references app.accounts (org, code), check ((debit = 0) <> (credit = 0) or (money is not null and debit = 0 and credit = 0 and amt <> 0)));
create index on app.gl (org, account, date); create index on app.gl (org, date); create index on app.gl (src); create index on app.gl (entry); create index on app.gl (party) where party is not null; create index on app.gl (shift) where shift is not null; create index on app.gl (money) where money is not null;

create table app.done (org uuid not null references app.orgs on delete cascade, client_id uuid not null, member uuid not null, fn text not null, result jsonb, at timestamptz not null default now(), primary key (org, client_id));
create table app.approvals (id uuid primary key default gen_random_uuid(), org uuid not null references app.orgs on delete cascade, asked_by uuid not null, approver uuid not null, approver_name text not null, needs jsonb not null, used_at timestamptz, at timestamptz not null default now());

-- history cannot be rewritten, not even by a mistake in the rules
create function app.frozen() returns trigger language plpgsql as $$ begin raise exception 'This history cannot be changed'; end $$;
create trigger gl_frozen before update or delete on app.gl for each row when (current_setting('app.purge', true) is distinct from 'on') execute function app.frozen();
create trigger moves_frozen before update or delete on app.moves for each row when (current_setting('app.purge', true) is distinct from 'on') execute function app.frozen();
create function app.balanced() returns trigger language plpgsql security definer set search_path = '' as $$ begin
  if (select sum(debit) - sum(credit) from app.gl where entry = new.entry) <> 0 then raise exception 'The two sides of this entry do not match'; end if; return null; end $$;
create constraint trigger gl_balanced after insert on app.gl deferrable initially deferred for each row execute function app.balanced();
create function app.log_kept() returns trigger language plpgsql as $$ begin if old.kind = 'activity' then raise exception 'The activity log cannot be changed'; end if; return case when tg_op = 'DELETE' then old else new end; end $$;
create trigger recs_log before update or delete on app.recs for each row when (current_setting('app.purge', true) is distinct from 'on') execute function app.log_kept();

do $$ declare t text; begin for t in select tablename from pg_tables where schemaname = 'app' loop execute format('alter table app.%I enable row level security', t); end loop; end $$; -- no policies: nobody reads these tables directly

-- who is asking
create type app.ctx as (org uuid, uid uuid, member uuid, name text, role text, perms text[], max_disc numeric, rev bigint, lock_date date, data jsonb);

create function app.today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Africa/Harare')::date $$;
create function app.num(v jsonb, k text, d numeric default 0) returns numeric language plpgsql immutable set search_path = '' as $$ declare s text := nullif(trim(v ->> k), ''); n numeric; begin
  if s is null then return d; end if; begin n := s::numeric; exception when others then raise exception '"%" is not a number', left(s, 30); end;
  if n = 'NaN'::numeric or abs(n) > 1000000000000 then raise exception 'That number is not usable'; end if; return n; end $$;
create function app.txt(v jsonb, k text, maxlen int default 200) returns text language sql immutable set search_path = '' as $$ select nullif(left(trim(v ->> k), maxlen), '') $$;
create function app.uid_of(v jsonb, k text) returns uuid language plpgsql immutable set search_path = '' as $$ begin return nullif(trim(v ->> k), '')::uuid; exception when others then raise exception 'That record was not found'; end $$;
create function app.day(v jsonb, k text, d date) returns date language plpgsql stable set search_path = '' as $$ begin return coalesce(nullif(left(v ->> k, 10), '')::date, d); exception when others then raise exception 'That date is not right'; end $$;
create function app.can(c app.ctx, p text) returns boolean language sql immutable set search_path = '' as $$ select p = any(c.perms) $$;
create function app.must(c app.ctx, p text) returns void language plpgsql stable set search_path = '' as $$ begin if not (p = any(c.perms)) then raise exception 'You are not allowed to do this: %', coalesce((select label from app.perms where key = p), p) using errcode = '42501'; end if; end $$;
create function app.next_no(c app.ctx, p_prefix text) returns text language plpgsql set search_path = '' as $$ declare v bigint; k text := p_prefix || '-' || to_char(app.today(), 'YYYY'); begin
  insert into app.seqs values (c.org, k, 1) on conflict (org, key) do update set n = app.seqs.n + 1 returning n into v; return k || '-' || lpad(v::text, 5, '0'); end $$;
create function app.log(c app.ctx, p_action text, p_ref text, p_details text) returns void language sql set search_path = '' as $$
  insert into app.recs (org, kind, date, member, data, rev) values (c.org, 'activity', app.today(), c.member, jsonb_build_object('timestamp', to_char(now() at time zone 'Africa/Harare', 'YYYY-MM-DD HH24:MI'), 'actorName', c.name, 'action', left(p_action, 80), 'reference', left(coalesce(p_ref, ''), 80), 'details', left(coalesce(p_details, ''), 400)), c.rev) $$;
create function app.put(c app.ctx, p_kind text, p_id uuid, p_no text, p_date date, p_party uuid, p_status text, p_data jsonb) returns uuid language plpgsql set search_path = '' as $$ declare v uuid; begin
  insert into app.recs (id, org, kind, no, date, party, status, member, data, rev) values (coalesce(p_id, gen_random_uuid()), c.org, p_kind, p_no, p_date, p_party, p_status, c.member, jsonb_strip_nulls(p_data), c.rev)
  on conflict (id) do update set no = excluded.no, date = excluded.date, party = excluded.party, status = excluded.status, data = excluded.data, rev = excluded.rev where app.recs.org = excluded.org and app.recs.kind = excluded.kind returning id into v;
  if v is null then raise exception 'That record was not found'; end if; return v; end $$;
create function app.get(c app.ctx, p_kind text, p_id uuid) returns app.recs language plpgsql set search_path = '' as $$ declare r app.recs; begin
  select * into r from app.recs where id = p_id and org = c.org and kind = p_kind and not gone for update; if not found then raise exception 'That record was not found. It may have been removed'; end if; return r; end $$;
create function app.open_day(c app.ctx, d date) returns void language plpgsql stable set search_path = '' as $$ begin
  if c.lock_date is not null and d <= c.lock_date then raise exception 'The books are locked up to %. Use a later date', to_char(c.lock_date, 'DD Mon YYYY'); end if;
  if d > app.today() + 1 then raise exception 'That date is in the future'; end if; if d < date '2000-01-01' then raise exception 'That date is too old'; end if; end $$;
create function app.branch(c app.ctx, b text) returns text language plpgsql stable set search_path = '' as $$ declare v text := coalesce(nullif(trim(b), ''), c.data -> 'branches' ->> 0); begin
  if not coalesce(c.data -> 'branches', '[]') ? v then raise exception 'There is no branch called %', v; end if; return v; end $$;

-- rates: how many of a currency make one US dollar
create function app.rate_at(c app.ctx, p_code text, p_at timestamptz default now()) returns numeric language plpgsql stable set search_path = '' as $$ declare r numeric; begin
  if p_code = 'USD' then return 1; end if;
  select rate into r from app.rates where org = c.org and code = p_code and at <= p_at order by at desc, id desc limit 1;
  if r is null then select rate into r from app.rates where org = c.org and code = p_code order by at, id limit 1; end if;
  if r is null then raise exception 'Set the % rate first, in Settings', p_code; end if; return r; end $$;

-- the ledger. Lines: a = account, d/c = US$ in or out, money = bank or cash account, amt = amount in that account's own currency, party, shift, branch
create function app.post(c app.ctx, p_date date, p_kind text, p_src uuid, p_memo text, p_lines jsonb) returns uuid language plpgsql set search_path = '' as $$
declare v uuid := gen_random_uuid(); l jsonb; m app.money; v_d numeric := 0; v_c numeric := 0; d numeric; k numeric; begin
  perform app.open_day(c, p_date);
  for l in select * from jsonb_array_elements(p_lines) loop d := round(app.num(l, 'd'), 2); k := round(app.num(l, 'c'), 2);
    if d < 0 then k := k - d; d := 0; end if; if k < 0 then d := d - k; k := 0; end if;
    if d > 0 and k > 0 then if d >= k then d := d - k; k := 0; else k := k - d; d := 0; end if; end if;
    if d = 0 and k = 0 and app.num(l, 'amt') = 0 then continue; end if;
    if not exists (select 1 from app.accounts where org = c.org and code = l ->> 'a' and active) then raise exception 'Account % is not in use', l ->> 'a'; end if;
    if l ->> 'money' is not null then select * into m from app.money where id = (l ->> 'money')::uuid and org = c.org for update; if not found then raise exception 'That bank or cash account was not found'; end if;
      update app.money set bal = bal + app.num(l, 'amt'), bal_usd = bal_usd + d - k, rev = c.rev where id = m.id;
    elsif l ->> 'a' in ('1010', '1020', '1030') then raise exception 'Choose which bank or cash account this is'; end if;
    insert into app.gl (org, entry, date, account, debit, credit, party, money, amt, shift, branch, src_kind, src, memo, by_name)
      values (c.org, v, p_date, l ->> 'a', d, k, (l ->> 'party')::uuid, (l ->> 'money')::uuid, case when l ->> 'money' is not null then app.num(l, 'amt') end, (l ->> 'shift')::uuid, l ->> 'branch', p_kind, p_src, left(p_memo, 200), c.name);
    v_d := v_d + d; v_c := v_c + k; end loop;
  if v_d <> v_c then raise exception 'The two sides do not match: % and %', v_d, v_c; end if;
  update app.recs r set data = r.data || jsonb_build_object('currentBalance', coalesce((select sum(debit - credit) from app.gl where party = r.id and account = '1100'), 0), 'lastActivityDate', greatest(r.data ->> 'lastActivityDate', p_date::text)), rev = c.rev
    where r.org = c.org and r.kind = 'contractor' and r.id in (select (x ->> 'party')::uuid from jsonb_array_elements(p_lines) x where x ->> 'a' = '1100' and x ->> 'party' is not null);
  return v; end $$;
create function app.unpost(c app.ctx, p_src uuid, p_date date, p_memo text) returns void language plpgsql set search_path = '' as $$ declare v jsonb; begin -- undoes everything this record has posted, by posting the opposite
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('a', account, 'd', cr, 'c', db, 'party', party, 'money', money, 'amt', -am, 'shift', shift, 'branch', branch))) into v
    from (select account, party, money, shift, branch, sum(debit) db, sum(credit) cr, sum(amt) am from app.gl where org = c.org and src = p_src group by 1, 2, 3, 4, 5) t where db <> cr or coalesce(am, 0) <> 0;
  if v is not null then perform app.post(c, p_date, 'undo', p_src, p_memo, v); end if; end $$;

-- stock, at average cost. The value of stock on the shelves always equals the stock account in the ledger
create function app.stock_out(c app.ctx, p_product uuid, p_branch text, p_qty numeric, p_kind text, p_src uuid, p_date date) returns numeric language plpgsql set search_path = '' as $$ declare p app.products; v numeric; begin
  select * into p from app.products where id = p_product and org = c.org for update; if not found then raise exception 'That item was not found'; end if; if p.kind <> 'stock' or p_qty = 0 then return 0; end if;
  v := case when p.qty > 0 and p_qty = p.qty then p.value when p.qty > 0 and p_qty > p.qty then p.value + round((p_qty - p.qty) * p.cost, 2) when p.qty > 0 then least(p.value, round(p_qty * p.value / p.qty, 2)) else round(p_qty * p.cost, 2) end;
  update app.products set qty = qty - p_qty, value = value - v, rev = c.rev, updated_at = now() where id = p.id;
  insert into app.stock values (c.org, p.id, p_branch, -p_qty) on conflict (product, branch) do update set qty = app.stock.qty - p_qty;
  insert into app.moves (org, product, branch, qty, value, kind, src, date, by_name) values (c.org, p.id, p_branch, -p_qty, -v, p_kind, p_src, p_date, c.name); return v; end $$;
create function app.stock_in(c app.ctx, p_product uuid, p_branch text, p_qty numeric, p_value numeric, p_kind text, p_src uuid, p_date date) returns numeric language plpgsql set search_path = '' as $$ declare p app.products; v numeric; q numeric; begin -- returns how much the stock account goes up
  select * into p from app.products where id = p_product and org = c.org for update; if not found then raise exception 'That item was not found'; end if; if p.kind <> 'stock' or p_qty = 0 then return 0; end if;
  q := p.qty + p_qty; v := case when p.qty >= 0 then p.value + p_value else round(q * p_value / p_qty, 2) end; -- coming back from below zero: what is left is worth what was just paid
  update app.products set qty = q, value = v, cost = case when q > 0 then v / q when p_value > 0 then p_value / p_qty else cost end, rev = c.rev, updated_at = now() where id = p.id;
  insert into app.stock values (c.org, p.id, p_branch, p_qty) on conflict (product, branch) do update set qty = app.stock.qty + p_qty;
  insert into app.moves (org, product, branch, qty, value, kind, src, date, by_name) values (c.org, p.id, p_branch, p_qty, v - p.value, p_kind, p_src, p_date, c.name); return v - p.value; end $$;

-- cash, bank and mobile money
create function app.money_make(c app.ctx, p_purpose text, p_branch text, p_cur text, p_type text, p_name text) returns uuid language plpgsql set search_path = '' as $$ declare v uuid; begin
  select id into v from app.money where org = c.org and purpose = p_purpose and coalesce(branch, '') = coalesce(p_branch, '') and currency = p_cur; if found then return v; end if;
  insert into app.money (org, name, type, currency, purpose, branch, rev) values (c.org, p_name || case when exists (select 1 from app.money where org = c.org and name = p_name) then ' (2)' else '' end, p_type, p_cur, p_purpose, p_branch, c.rev) returning id into v; return v; end $$;
create type app.way as (id uuid, name text, currency text, type text, shift uuid);
create function app.cur_name(c text) returns text language sql immutable set search_path = '' as $$ select case c when 'ZWG' then 'ZiG' when 'ZAR' then 'Rand' else c end $$;
create function app.open_shift(c app.ctx, p_branch text) returns uuid language sql stable set search_path = '' as $$ select id from app.recs where org = c.org and kind = 'shift' and status = 'Open' and member = c.member and data ->> 'branch' = p_branch and not gone limit 1 $$;
create function app.way(c app.ctx, p_method text, p_branch text, p_till boolean default true) returns app.way language plpgsql set search_path = '' as $$ declare m jsonb; w app.way; a app.money; s uuid; begin -- which account a payment method goes to
  select x into m from jsonb_array_elements(c.data -> 'methods') x where x ->> 'name' = p_method and coalesce((x ->> 'active')::boolean, true);
  if m is null then select * into a from app.money where org = c.org and active and (id::text = p_method or name = p_method); if not found then raise exception 'There is no payment method called %', coalesce(p_method, '(blank)'); end if;
    if a.purpose = 'till' then raise exception 'Money leaves a till through cash-up'; end if; return (a.id, a.name, a.currency, case a.type when 'Cash Till' then 'cash' when 'Bank' then 'bank' else 'mobile' end, null)::app.way; end if;
  w.name := p_method; w.currency := m ->> 'currency'; w.type := m ->> 'type';
  if w.type = 'cash' then s := case when p_till then app.open_shift(c, p_branch) end;
    if s is not null then w.shift := s; w.id := app.money_make(c, 'till', p_branch, w.currency, 'Cash Till', 'Till cash ' || app.cur_name(w.currency) || ', ' || p_branch);
    else w.id := app.money_make(c, 'safe', p_branch, w.currency, 'Cash Till', 'Shop safe ' || app.cur_name(w.currency) || ', ' || p_branch); end if;
  else select id into w.id from app.money where org = c.org and id::text = m ->> 'accountId' and currency = w.currency;
    if w.id is null then w.id := app.money_make(c, 'method:' || p_method, null, w.currency, case w.type when 'bank' then 'Bank' else 'Mobile Money' end, p_method || ' account'); end if; end if; return w; end $$;
create function app.money_code(p uuid) returns text language sql stable set search_path = '' as $$ select case when type = 'Mobile Money' then '1030' when currency = 'USD' then '1010' else '1020' end from app.money where id = p $$;
create function app.money_in(w app.way, p_amt numeric, p_usd numeric, p_branch text) returns jsonb language sql stable set search_path = '' as $$ select jsonb_strip_nulls(jsonb_build_object('a', app.money_code(w.id), 'd', p_usd, 'money', w.id, 'amt', p_amt, 'shift', w.shift, 'branch', p_branch)) $$;
create function app.money_out(w app.way, p_amt numeric, p_usd numeric, p_branch text) returns jsonb language plpgsql stable set search_path = '' as $$ declare m app.money; v numeric; begin -- lines for money leaving. Other currencies leave at what they cost us; the difference is an exchange gain or loss
  select * into m from app.money where id = w.id; v := case when m.currency = 'USD' then p_usd when m.bal > 0 and m.bal_usd > 0 then case when p_amt >= m.bal then m.bal_usd + round((p_amt - m.bal) * p_usd / nullif(p_amt, 0), 2) else round(m.bal_usd * p_amt / m.bal, 2) end else p_usd end;
  return jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('a', app.money_code(w.id), 'c', v, 'money', w.id, 'amt', -p_amt, 'shift', w.shift, 'branch', p_branch)), jsonb_build_object('a', '7010', 'd', v - p_usd, 'branch', p_branch)); end $$;
create function app.expense_code(c app.ctx, p_cat text) returns text language plpgsql set search_path = '' as $$ declare v text; n text := left(trim(coalesce(p_cat, '')), 80); begin -- each expense category is its own account
  if n = '' then raise exception 'Choose a category'; end if;
  select code into v from app.accounts where org = c.org and (code = n or lower(name) = lower(n)) and type = 'expense' and active; if found then return v; end if;
  if exists (select 1 from app.accounts where org = c.org and lower(name) = lower(n)) then raise exception '"%" cannot be used as an expense category', n; end if;
  select g::text into v from generate_series(6100, 6999) g where not exists (select 1 from app.accounts where org = c.org and code = g::text) order by g limit 1;
  insert into app.accounts (org, code, name, type, rev) values (c.org, v, n, 'expense', c.rev); return v; end $$;

-- approval: something above a person's own limit needs someone with the right to say yes, with their PIN
create function app.need(c app.ctx, p_needs jsonb, p_approval uuid) returns text language plpgsql set search_path = '' as $$ declare a app.approvals; n jsonb; begin
  if jsonb_array_length(coalesce(p_needs, '[]')) = 0 then return null; end if;
  if p_approval is null then raise exception '%', (select string_agg(x ->> 'why', '. ') from jsonb_array_elements(p_needs) x) using errcode = 'BF001', detail = p_needs::text; end if;
  select * into a from app.approvals where id = p_approval and org = c.org and asked_by = c.member and used_at is null and at > now() - interval '10 minutes' for update; if not found then raise exception 'That approval has run out. Ask again'; end if;
  for n in select * from jsonb_array_elements(p_needs) loop if not exists (select 1 from jsonb_array_elements(a.needs) x where x ->> 'action' = n ->> 'action' and app.num(x, 'value') >= app.num(n, 'value')) then raise exception 'That approval was for something else. Ask again' using errcode = 'BF001', detail = p_needs::text; end if; end loop;
  update app.approvals set used_at = now() where id = a.id; return a.approver_name; end $$;
