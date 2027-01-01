-- Quality check, January 2027: unfinished work kept as drafts, whole items stay whole, plain reasons when something cannot be saved, and a few doors closed.
set check_function_bodies = off;
create function app.patch_fn(f text, variadic w text[]) returns void language plpgsql set search_path = '' as $$ declare s text := pg_get_functiondef(f::regproc); i int; begin for i in 1 .. array_length(w, 1) / 2 loop if position(w[i * 2 - 1] in s) = 0 then raise exception 'In % these words were not found: %', f, left(w[i * 2 - 1], 80); end if; s := replace(s, w[i * 2 - 1], w[i * 2]); end loop; execute s; end $$;

-- ---------- whole items ----------
-- things that are counted one by one. An item can be told otherwise with data.split
create function app.splits(p_unit text, d jsonb) returns boolean language sql immutable set search_path = '' as $$ select coalesce((d ->> 'split')::boolean, lower(trim(coalesce(p_unit, 'each'))) !~ '^(each|ea|piece|pieces|pc|pcs|unit|units|item|items|box|boxes|bag|bags|set|sets|pair|pairs|pack|packs|packet|packets|sheet|sheets|tin|tins|bucket|buckets|drum|drums|bottle|bottles|tube|tubes|carton|cartons|bundle|bundles|roll|rolls|length|lengths|pallet|pallets|brick|bricks|block|blocks)$') $$;
create function app.whole(c app.ctx, p_id uuid, q numeric, keep numeric default null) returns void language plpgsql stable set search_path = '' as $$ declare pr app.products; begin
  if q % 1 = 0 or q = keep or p_id is null then return; end if; select * into pr from app.products where id = p_id and org = c.org; if not found or pr.kind = 'service' or app.splits(pr.unit, pr.data) then return; end if;
  raise exception '% is sold whole, so % cannot be used. Enter a whole number. If you do sell part of one, tick "Can be sold in parts" on the item first', pr.name, app.qty(q); end $$;
-- an item that has already moved in parts carries on as it was
update app.products p set data = p.data || '{"split":true}' where not app.splits(p.unit, p.data) and p.kind <> 'service' and exists (select 1 from app.moves m where m.product = p.id and m.qty % 1 <> 0);
select app.patch_fn('app.show_product', 'select x.data ||', 'select x.data || jsonb_build_object(''split'', x.kind = ''service'' or app.splits(x.unit, x.data)) ||');
select app.patch_fn('app.save_product', '''openPrice'', (p ->> ''openPrice'')::boolean,', '''openPrice'', (p ->> ''openPrice'')::boolean, ''split'', (p ->> ''split'')::boolean,', 'if pr < 0 or co < 0 then', 'if app.num(p, ''reorderLevel'') < 0 then raise exception ''The reorder level cannot be below zero''; end if; if pr < 0 or co < 0 then');
select app.patch_fn('app.price_lines', 'seen := seen || pr.id; lp :=', 'seen := seen || pr.id; perform app.whole(c, pr.id, q); lp :=');
select app.patch_fn('app.do_po', 'seen := seen || pr.id;', 'seen := seen || pr.id; perform app.whole(c, pr.id, q);');
select app.patch_fn('app.do_po_receive', 'if q < lft then done := false; end if;', 'perform app.whole(c, (i ->> ''productId'')::uuid, q, lft); if q < lft then done := false; end if;', 'then app.num(p -> ''qtys'', i ->> ''productId'') else 1 end;', 'then round(app.num(p -> ''qtys'', i ->> ''productId''), 3) else 1 end;');
select app.patch_fn('app.do_po_edit', 'if q < nq then q := nq; end if;', 'if q < nq then q := nq; end if; perform app.whole(c, (i ->> ''productId'')::uuid, q, app.num(i, ''qty'')), app.whole(c, (i ->> ''productId'')::uuid, nq, rq);');
select app.patch_fn('app.do_count', 'if e ? ''systemQty''', 'perform app.whole(c, pr.id, now_q, was); if e ? ''systemQty''');
select app.patch_fn('app.do_transfer', 'if have < q then', 'perform app.whole(c, pr.id, q, have); if have < q then');
select app.patch_fn('app.do_writeoff', 'if have < q then', 'perform app.whole(c, pr.id, q, have); if have < q then');
select app.patch_fn('app.do_unpack', 'if have < k then', 'perform app.whole(c, a.id, k, have), app.whole(c, b.id, k * sz); if have < k then');
select app.patch_fn('app.do_sale_undo', 'if back < left_q then all_back := false; end if;', 'if mode = ''return'' then perform app.whole(c, case when i ->> ''kind'' in (''stock'', ''kit'') then (i ->> ''productId'')::uuid end, back, left_q); end if; if back < left_q then all_back := false; end if;');
select app.patch_fn('app.do_collect', 'if q > 0 then net :=', 'perform app.whole(c, case when i ->> ''kind'' in (''stock'', ''kit'') then (i ->> ''productId'')::uuid end, q, lft); if q > 0 then net :=');
select app.patch_fn('app.do_sale_edit', 'if price < 0 then raise exception ''A price cannot be below zero''; end if; if disc', 'perform app.whole(c, case when old ->> ''kind'' in (''stock'', ''kit'') then (old ->> ''productId'')::uuid end, q, app.num(old, ''qty'')); if price < 0 then raise exception ''A price cannot be below zero''; end if; if disc');

-- ---------- dates and amounts that cannot be right ----------
select app.patch_fn('app.make_sale', 'no := app.next_no(c, ''INV'');', 'if owed > 0 and (app.day(p, ''dueDate'', d) < d or app.day(p, ''dueDate'', d) > d + 366) then raise exception ''The pay-by date must be between the day of the sale and one year later''; end if; no := app.next_no(c, ''INV'');');
select app.patch_fn('app.do_bill', 'if vat < 0 or vat >= tot then', 'if app.day(p, ''dueDate'', d) < d then raise exception ''The pay-by date (%) is before the bill date (%)'', app.day(p, ''dueDate'', d), d; end if; if vat < 0 or vat >= tot then');
select app.patch_fn('app.do_currency', 'if cd = ''USD'' then', 'if app.num(p, ''rate'') < 0 then raise exception ''A rate cannot be below zero''; end if; if cd = ''USD'' then');
select app.patch_fn('app.do_advance', 'if amt <= 0 or u <= 0 then', 'if app.num(p, ''monthlyDeduction'', u) < 0 then raise exception ''The monthly deduction cannot be below zero''; end if; if amt <= 0 or u <= 0 then');
select app.patch_fn('app.do_recurring', 'if k = ''invoice'' then', 'if app.day(p, ''nextRunDate'', app.today()) not between app.today() - 366 and app.today() + 1830 then raise exception ''The next date must be within a year back and five years ahead''; end if; if k = ''invoice'' then');
select app.patch_fn('app.do_employee', 'if (x ->> ''dob'')::date', 'if (x ->> ''startDate'')::date > app.today() + 366 then raise exception ''The start date is more than a year away. Check the year''; end if; if (x ->> ''dob'')::date');
select app.patch_fn('app.fixer', 'length(w) < 4 then', 'length(w) < 4 or w !~ ''[[:alpha:]]{2}'' then', 'Write the reason for the change', 'Write the reason for the change in words');

select app.patch_fn('app.do_account', 'else if cd !~ ''^[0-9]{4}$'' then', 'else if cd is null or cd !~ ''^[0-9]{4}$'' then');
select app.patch_fn('app.do_currency', 'if cd !~ ''^[A-Z]{3}$'' then', 'if cd is null or cd !~ ''^[A-Z]{3}$'' then');
select app.patch_fn('app.do_sale_undo', 'if mode not in (''void'', ''return'') then', 'if mode is null or mode not in (''void'', ''return'') then');
select app.patch_fn('app.do_money', 'else if p ->> ''currency'' <> ''USD'' then', 'else if coalesce(p ->> ''accountType'', '''') not in (''Bank'', ''Mobile Money'', ''Cash Till'') then raise exception ''Choose what kind of account it is''; end if; if p ->> ''currency'' <> ''USD'' then');

-- ---------- doors ----------
select app.patch_fn('app.do_sale', 'where id = (p ->> ''quoteId'')::uuid and', 'where id = (p ->> ''quoteId'')::uuid and org = c.org and');
-- a new company can be started by someone who already owns one, or when there is none yet. A stranger who signs up gets nothing
create function app.may_start(u uuid) returns boolean language sql stable set search_path = '' as $$ select not exists (select 1 from app.orgs) or exists (select 1 from app.members where user_id = u and active and role = 'owner') or exists (select 1 from app.sys where key = 'new_companies' and val = 'on') and not exists (select 1 from app.members where user_id = u and active) $$;
select app.patch_fn('app.new_company', 'if exists (select 1 from app.members where user_id = u and active) and not exists (select 1 from app.members where user_id = u and active and role = ''owner'') then raise exception ''Only an owner can add a company''', 'if not app.may_start(u) then raise exception ''%'', case when exists (select 1 from app.members where user_id = u and active) then ''Only an owner can add a company'' else ''New companies cannot be added here. Ask the owner of the company to add you'' end');
-- when a password is reset, every phone and computer that was signed in with the old one is signed out
create function app.sign_out(u uuid) returns void language plpgsql set search_path = '' as $$ begin if to_regclass('auth.sessions') is not null then execute 'delete from auth.sessions where user_id = $1' using u; end if; exception when insufficient_privilege then null; end $$;
select app.patch_fn('public.bf_staff', 'update app.people set login_fails = 0, locked_until = null where user_id = m.user_id; update app.orgs', 'update app.people set login_fails = 0, locked_until = null where user_id = m.user_id; perform app.sign_out(m.user_id); update app.orgs');
do $$ begin if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rls_auto_enable') then execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated'; end if; end $$;
-- a sale made without internet skips the PIN, because the goods have already gone. So everyone who may approve is told at once
alter table app.bell drop constraint bell_kind_check; alter table app.bell add constraint bell_kind_check check (kind in ('report', 'stock', 'problem', 'staff', 'check'));
create function app.tell_offline(c app.ctx, p_no text, p_total numeric, flags jsonb) returns void language plpgsql set search_path = '' as $$ declare m app.members; why text; begin
  why := concat_ws('. ', (select string_agg(x ->> 'why', '. ') from jsonb_array_elements(coalesce(flags -> 'check', '[]')) x), case when flags ? 'overLimit' then 'The customer is over the credit limit' end, case when flags ? 'late' then 'It arrived more than two days after it was made' end); if why = '' then return; end if;
  for m in select * from app.members x where x.org = c.org and x.active and x.id <> c.member loop if array['approve', 'records.edit'] && app.member_perms(m) then insert into app.bell (org, member, kind, title, body) values (c.org, m.id, 'check', p_no || ' was made offline without approval', jsonb_build_object('text', p_no || ', ' || to_char(p_total, 'FM999,999,990.00') || ', by ' || c.name || '. ' || why || '. Open the sale and check it.')); end if; end loop;
  end $$;
select app.patch_fn('app.make_sale', 'if v_at < now() - interval ''30 days'' then', 'if off and v_at < now() - interval ''2 days'' then flags := flags || ''{"late":true}''; end if; if v_at < now() - interval ''30 days'' then', 'perform app.fiscal_add(c, id, null, br, res);', 'perform app.fiscal_add(c, id, null, br, res); if off then perform app.tell_offline(c, no, total, flags); end if;');

-- ---------- drafts: unfinished sales and purchases ----------
-- No number, no stock, no money. Only what was typed, kept so the person can carry on later on any device
create function app.draft_perm(t text) returns text[] language sql immutable set search_path = '' as $$ select case t when 'sale' then '{sales.till}' when 'invoice' then '{sales.invoice}' when 'quote' then '{quotes.edit}' when 'po' then '{po.edit}' when 'bill' then '{bills.edit}' when 'expense' then '{expenses.add}' end::text[] $$;
select app.patch_fn('app.kind_perm', 'when ''bankTx'' then', 'when ''draft'' then case d ->> ''type'' when ''sale'' then ''{sales.view_all}''::text[] when ''invoice'' then ''{sales.view_all}''::text[] when ''quote'' then ''{quotes.edit}''::text[] when ''po'' then ''{po.edit}''::text[] when ''bill'' then ''{bills.edit}''::text[] when ''expense'' then ''{expenses.view}''::text[] else ''{}''::text[] end when ''bankTx'' then');
select app.patch_fn('app.sees', 'r.member = c.member and r.kind in (''sale'', ''shift'', ''expense'', ''hqCash'')', 'r.member = c.member and r.kind in (''sale'', ''shift'', ''expense'', ''hqCash'', ''draft'')');
create function app.do_draft(c app.ctx, p jsonb) returns jsonb language plpgsql set search_path = '' as $$ <<me>> declare t text := p ->> 'type'; r app.recs; id uuid := app.uid_of(p, 'id'); x jsonb; begin
  if app.draft_perm(t) is null then raise exception 'This kind of work cannot be kept as a draft'; end if; if not app.draft_perm(t) && c.perms then perform app.must(c, (app.draft_perm(t))[1]); end if;
  if jsonb_typeof(p -> 'form') is distinct from 'object' then raise exception 'There is nothing to keep yet'; end if; if pg_column_size(p -> 'form') > 200000 then raise exception 'This draft is too big to keep. Save it as two'; end if;
  if id is not null then select * into r from app.recs q where q.id = me.id and q.org = c.org and q.kind = 'draft' and not q.gone and q.data ->> 'type' = t; if not found or not app.sees(c, r) then id := null; r := null; end if; end if; -- finished or deleted on another device: kept as a new one, so nothing typed is lost
  if r.id is null and (select count(*) from app.recs q where q.org = c.org and q.kind = 'draft' and not q.gone and q.member = c.member) >= 100 then raise exception 'You already have 100 drafts. Finish or delete some first'; end if;
  x := jsonb_strip_nulls(jsonb_build_object('type', t, 'party', app.txt(p, 'party', 140), 'note', app.txt(p, 'note', 160), 'total', round(app.num(p, 'total'), 2), 'lines', round(app.num(p, 'lines')), 'branch', app.txt(p, 'branch', 60), 'by', coalesce(r.data ->> 'by', c.name), 'byId', coalesce(r.member, c.member), 'at', to_char(app.harare(now()), 'YYYY-MM-DD HH24:MI'), 'changedBy', case when r.id is not null and r.member <> c.member then c.name end)) || jsonb_build_object('form', p -> 'form');
  id := coalesce(r.id, gen_random_uuid()); insert into app.recs (id, org, kind, date, member, status, data, rev) values (id, c.org, 'draft', app.today(), c.member, 'Draft', x, c.rev) on conflict on constraint recs_pkey do update set data = excluded.data, rev = excluded.rev, date = excluded.date; return jsonb_build_object('id', id); end $$;
create function app.do_draft_remove(c app.ctx, p jsonb) returns jsonb language plpgsql set search_path = '' as $$ declare r app.recs; begin select * into r from app.recs where id = app.uid_of(p, 'id') and org = c.org and kind = 'draft' and not gone; if not found or not app.sees(c, r) then return '{}'; end if;
  update app.recs set gone = true, status = 'Deleted', rev = c.rev where id = r.id; perform app.log(c, 'Deleted draft', '', concat_ws(', ', r.data ->> 'type', r.data ->> 'party', 'by ' || (r.data ->> 'by'))); return '{}'; end $$;
insert into app.fns values ('draft', '{sales.till,sales.invoice,quotes.edit,po.edit,bills.edit,expenses.add}', true), ('draft_remove', '{sales.till,sales.invoice,quotes.edit,po.edit,bills.edit,expenses.add}', true);
-- the real record has been saved, so its draft goes, in the same step. A draft can only be finished once
create function app.draft_done(c app.ctx, p jsonb) returns void language plpgsql set search_path = '' as $$ declare r app.recs; begin
  select * into r from app.recs where id = app.uid_of(p, 'draftId') and org = c.org and kind = 'draft' for update; if r.id is not null and not app.sees(c, r) then return; end if;
  if r.id is null or r.gone then if coalesce((p ->> 'offline')::boolean, false) or coalesce((p ->> 'sure')::boolean, false) then return; end if; raise exception 'This draft was already %, perhaps on another device. Save it anyway as another one?', case when r.status = 'Done' then 'finished' else 'deleted' end using errcode = 'BF005'; end if;
  update app.recs set gone = true, status = 'Done', rev = c.rev where id = r.id; end $$;

select app.patch_fn('app.show_org', '''epoch'', o.epoch,', '''epoch'', o.epoch, ''ownerName'', (select name from app.roles where org = o.id and key = ''owner''),');
-- ---------- plain reasons ----------
create function app.plain(st text, msg text) returns text language sql immutable set search_path = '' as $$ select case
  when st in ('22P02', '22007', '22008', '22003', '22023', '22004') then 'Something in this form could not be read' || coalesce(': "' || left(substring(msg from '"([^"]*)"$'), 40) || '"', '') || '. Check the numbers, dates and ticks, then try again'
  when st = '23505' then 'This is already in the system, so it was not saved a second time' when st in ('23502', '23514') then 'Something needed was left out, or a choice is not allowed here. Check the form and try again' when st = '23503' then 'This is still linked to another record, or the record it belongs to is gone'
  when st in ('54000', '54001', '22001') then 'That is too much to save at once. Make it smaller' else 'BuildForge could not finish this, so nothing was saved. Try again. If it happens again, send this code to support: ' || st end $$;
select app.patch_fn('public.bf', 'd app.done; mail text; begin', 'd app.done; mail text; x_st text; x_msg text; x_det text; x_hint text; x_ctx text; x_own text; begin',
  'into res using c, p - ''org'';', 'into res using c, p - ''org''; if p ? ''draftId'' and f.name in (''sale'', ''po'', ''bill'', ''expense'', ''document'') and not coalesce((res ->> ''again'')::boolean, false) then perform app.draft_done(c, p); end if;',
  'or exists (select 1 from app.members where user_id = u and active and role = ''owner''),', 'and app.may_start(u) or exists (select 1 from app.members where user_id = u and active and role = ''owner''),',
  'return res; end $function$', 'return res;
exception when others then get stacked diagnostics x_st = returned_sqlstate, x_msg = message_text, x_det = pg_exception_detail, x_hint = pg_exception_hint, x_ctx = pg_exception_context;
  if x_st in (''40001'', ''40P01'', ''55P03'') or x_st like ''53%'' or x_st like ''08%'' then raise; end if; -- busy. The screen tries again
  if x_st in (''P0001'', ''42501'', ''28000'') and x_msg !~ ''^(permission denied|must be owner)'' or x_st like ''BF%'' then select name into x_own from app.roles where org = o.id and key = ''owner''; if x_own !~* ''owner'' then x_msg := replace(replace(replace(x_msg, ''the owner'', ''the '' || x_own), ''an owner'', case when x_own ~* ''^[aeiou]'' then ''an '' else ''a '' end || x_own), ''one owner'', ''one '' || x_own); end if; raise exception ''%'', x_msg using errcode = x_st, detail = coalesce(x_det, ''''); end if;
  raise log ''BuildForge problem in %: % % | %'', fn, x_st, x_msg, left(x_ctx, 1500); raise exception ''%'', app.plain(x_st, x_msg) using errcode = ''BF900'', detail = coalesce(x_st, ''''); end $function$');
revoke all on all functions in schema app from public, anon, authenticated;
drop function app.patch_fn(text, text[]);
