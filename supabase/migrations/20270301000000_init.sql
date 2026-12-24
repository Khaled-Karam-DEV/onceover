-- Onceover. One rule matters more than the rest: a supplier's bill gets onto the pay list once.
-- It is held by a unique index, so it stands however many people press the button, and whoever writes the client.

create table public.kitchens (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  timezone text not null default 'America/New_York',
  made_at timestamptz not null default now()
);
create table public.members (
  kitchen_id uuid not null references public.kitchens on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (kitchen_id, user_id)
);
create index members_user on public.members (user_id);

-- INV-4471, inv 4471 and 04471 are one number. src/data/rules.ts has the same rule, and both run src/data/numbers.json.
create function public.number_key(number text) returns text language sql immutable strict parallel safe set search_path = '' as $$
  select regexp_replace(
    regexp_replace(regexp_replace(upper(number), '[^A-Z0-9]', '', 'g'), '^(INVOICE|INV|BILL)*(NO)?(?=[0-9])', ''),
    '(^|[A-Z])0+(?=[0-9])', '\1', 'g')
$$;
-- Café Roma and CAFE ROMA are one supplier. Both copies of this one run src/data/suppliers.json.
create function public.supplier_key(name text) returns text language sql immutable strict parallel safe set search_path = '' as $$
  select regexp_replace(upper(regexp_replace(regexp_replace(regexp_replace(regexp_replace(translate(normalize(name, NFKD), 'øØłŁđĐı', 'oOlLdDi'),
    '[æÆ]', 'ae', 'g'), '[œŒ]', 'oe', 'g'), '[ßẞ]', 'ss', 'g'), '&', 'and', 'g')), '[^A-Z0-9]', '', 'g')
$$;

create type public.bill_status as enum ('new', 'to_pay', 'paid', 'aside');

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  kitchen_id uuid not null references public.kitchens on delete cascade,
  status public.bill_status not null default 'new',
  supplier text check (length(supplier) <= 200),
  number text check (length(number) <= 60),
  date date,
  due date,
  lines jsonb not null default '[]',
  extras jsonb not null default '[]',
  total bigint check (abs(total) < 100000000000),
  file text not null,
  added_at timestamptz not null default now(),
  added_by uuid not null references auth.users,
  paid_on date,
  different_from uuid references public.bills on delete set null,
  gap_accepted boolean not null default false,
  supplier_key text generated always as (public.supplier_key(supplier)) stored,
  number_key text generated always as (public.number_key(number)) stored,
  -- What is owed or paid is whole, and only a paid bill has a day it was paid.
  constraint whole check (status in ('new', 'aside') or (supplier_key <> '' and number_key <> '' and date is not null and total is not null)),
  constraint paid_has_a_day check ((status = 'paid') = (paid_on is not null))
);
create unique index one_bill_once on public.bills (kitchen_id, supplier_key, number_key) where status in ('to_pay', 'paid');
create index bills_kitchen on public.bills (kitchen_id, added_at);

-- Who did what. Written by the functions below, never by a client, and nothing in it is ever changed.
create table public.trail (
  id bigint generated always as identity primary key,
  bill_id uuid not null references public.bills on delete cascade,
  kitchen_id uuid not null references public.kitchens on delete cascade,
  did text not null,
  by_user uuid not null references auth.users,
  at timestamptz not null default now(),
  note jsonb
);
create index trail_bill on public.trail (bill_id, at);

alter table public.kitchens enable row level security;
alter table public.members enable row level security;
alter table public.bills enable row level security;
alter table public.trail enable row level security;

create schema if not exists private;
create function private.is_member(kitchen uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.kitchen_id = kitchen and m.user_id = (select auth.uid()))
$$;
grant usage on schema private to authenticated;
revoke all on function private.is_member from public;
grant execute on function private.is_member to authenticated;

create policy "own kitchen" on public.kitchens for select to authenticated using (private.is_member(id));
create policy "own membership" on public.members for select to authenticated using (user_id = (select auth.uid()));
create policy "own bills" on public.bills for select to authenticated using (private.is_member(kitchen_id));
create policy "own trail" on public.trail for select to authenticated using (private.is_member(kitchen_id));

-- Reading is all a client may do to a table. Every change goes through a function.
revoke all on public.kitchens, public.members, public.bills, public.trail from anon, authenticated;
grant select on public.kitchens, public.members, public.bills, public.trail to authenticated;

-- Lines and extras come from a browser, so their shape is checked, not trusted.
create function private.clean_lines(raw jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare l jsonb; out jsonb := '[]';
begin
  if raw is null then return out; end if;
  if jsonb_typeof(raw) <> 'array' or jsonb_array_length(raw) > 500 then raise exception 'bad_lines'; end if;
  for l in select * from jsonb_array_elements(raw) loop
    if length(l->>'name') > 300 or (l->>'amount')::bigint is null then raise exception 'bad_lines'; end if;
    out := out || jsonb_strip_nulls(jsonb_build_object('name', coalesce(l->>'name', ''), 'qty', (l->>'qty')::numeric, 'price', (l->>'price')::bigint, 'amount', (l->>'amount')::bigint));
  end loop;
  return out;
end $$;
create function private.sum_of(rows jsonb) returns bigint language sql immutable set search_path = '' as $$
  select coalesce(sum((r->>'amount')::bigint), 0)::bigint from jsonb_array_elements(rows) r
$$;
create function private.today(kitchen uuid) returns date language sql stable set search_path = '' as $$
  select (now() at time zone k.timezone)::date from public.kitchens k where k.id = kitchen
$$;

-- Locks the bill, and refuses if it isn't yours or isn't where you think it is.
create function private.take(bill uuid, variadic allowed public.bill_status[]) returns public.bills language plpgsql set search_path = '' as $$
declare b public.bills;
begin
  select * into b from public.bills where id = bill for update;
  if b.id is null or not private.is_member(b.kitchen_id) then raise exception 'not_allowed'; end if;
  if not b.status = any (allowed) then raise exception 'locked'; end if;
  return b;
end $$;
create function private.note(b public.bills, did text, note jsonb default null) returns void language sql set search_path = '' as $$
  insert into public.trail (bill_id, kitchen_id, did, by_user, note) values (b.id, b.kitchen_id, did, (select auth.uid()), note)
$$;

create function public.add_bill(kitchen uuid, facts jsonb, file text) returns public.bills language plpgsql security definer set search_path = '' as $$
declare b public.bills;
begin
  if not private.is_member(kitchen) then raise exception 'not_allowed'; end if;
  if file is null or split_part(file, '/', 1) <> kitchen::text then raise exception 'not_allowed'; end if;
  insert into public.bills (kitchen_id, supplier, number, date, due, lines, extras, total, file, added_by)
  values (kitchen, nullif(trim(facts->>'supplier'), ''), nullif(trim(facts->>'number'), ''), (facts->>'date')::date, (facts->>'due')::date,
    private.clean_lines(facts->'lines'), private.clean_lines(facts->'extras'), (facts->>'total')::bigint, add_bill.file, (select auth.uid()))
  returning * into b;
  perform private.note(b, 'added');
  return b;
end $$;

create function public.correct_bill(bill uuid, facts jsonb) returns public.bills language plpgsql security definer set search_path = '' as $$
declare b public.bills := private.take(bill, 'new');
begin
  -- What a person said about the old figures says nothing about the new ones.
  update public.bills set supplier = nullif(trim(facts->>'supplier'), ''), number = nullif(trim(facts->>'number'), ''),
    date = (facts->>'date')::date, due = (facts->>'due')::date, lines = private.clean_lines(facts->'lines'), extras = private.clean_lines(facts->'extras'),
    total = (facts->>'total')::bigint, gap_accepted = false, different_from = null
  where id = b.id returning * into b;
  perform private.note(b, 'corrected');
  return b;
end $$;

create function public.approve_bill(bill uuid, different uuid default null, gap boolean default false) returns public.bills language plpgsql security definer set search_path = '' as $$
declare b public.bills := private.take(bill, 'new'); alike uuid[];
begin
  if coalesce(b.supplier_key, '') = '' or coalesce(b.number_key, '') = '' or b.date is null or b.total is null then raise exception 'incomplete'; end if;
  -- One at a time per kitchen, or two look-alikes could each miss the other.
  perform pg_advisory_xact_lock(hashtextextended(b.kitchen_id::text, 0));
  if exists (select 1 from public.bills o where o.kitchen_id = b.kitchen_id and o.supplier_key = b.supplier_key and o.number_key = b.number_key and o.status in ('to_pay', 'paid')) then
    raise exception 'same_bill';
  end if;
  select array_agg(o.id) into alike from public.bills o
  where o.kitchen_id = b.kitchen_id and o.status in ('to_pay', 'paid') and o.total = b.total
    -- The same supplier with another number, or the same number under another supplier's name.
    and case when o.supplier_key = b.supplier_key then abs(o.date - b.date) <= 45 else o.number_key = b.number_key end;
  if alike is not null and (different is null or different <> all (alike)) then raise exception 'looks_alike'; end if;
  if jsonb_array_length(b.lines) > 0 and private.sum_of(b.lines) + private.sum_of(b.extras) <> b.total then
    if not coalesce(gap, false) then raise exception 'gap'; end if;
  else gap := false; -- nothing to accept, whatever the page says
  end if;
  update public.bills set status = 'to_pay', different_from = (select o.id from public.bills o where o.id = different and o.kitchen_id = b.kitchen_id), gap_accepted = coalesce(gap, false)
  where id = b.id returning * into b;
  perform private.note(b, 'approved', jsonb_strip_nulls(jsonb_build_object('different_from', b.different_from, 'gap_accepted', nullif(b.gap_accepted, false))));
  return b;
exception when unique_violation then raise exception 'same_bill';
end $$;

create function public.put_aside(bill uuid) returns public.bills language plpgsql security definer set search_path = '' as $$
declare b public.bills := private.take(bill, 'new');
begin
  update public.bills set status = 'aside' where id = b.id returning * into b;
  perform private.note(b, 'put aside');
  return b;
end $$;
create function public.bring_back(bill uuid) returns public.bills language plpgsql security definer set search_path = '' as $$
declare b public.bills := private.take(bill, 'to_pay', 'aside');
begin
  update public.bills set status = 'new', gap_accepted = false, different_from = null where id = b.id returning * into b;
  perform private.note(b, 'brought back');
  return b;
end $$;
create function public.mark_paid(bill uuid) returns public.bills language plpgsql security definer set search_path = '' as $$
declare b public.bills := private.take(bill, 'to_pay');
begin
  update public.bills set status = 'paid', paid_on = private.today(b.kitchen_id) where id = b.id returning * into b;
  perform private.note(b, 'marked paid');
  return b;
end $$;
create function public.undo_paid(bill uuid) returns public.bills language plpgsql security definer set search_path = '' as $$
declare b public.bills := private.take(bill, 'paid');
begin
  if b.paid_on <> private.today(b.kitchen_id) then raise exception 'too_late'; end if;
  update public.bills set status = 'to_pay', paid_on = null where id = b.id returning * into b;
  perform private.note(b, 'payment undone');
  return b;
end $$;

-- Supabase lets everyone run every function in public. Only people who are signed in get these.
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_member to authenticated;
grant execute on function public.add_bill, public.correct_bill, public.approve_bill, public.put_aside, public.bring_back, public.mark_paid, public.undo_paid to authenticated;

-- The PDFs. A folder for each kitchen, and nobody else's.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('bills', 'bills', false, 10485760, '{application/pdf}');
    create policy "read own bills" on storage.objects for select to authenticated
      using (bucket_id = 'bills' and exists (select 1 from public.members m where m.user_id = (select auth.uid()) and m.kitchen_id::text = split_part(name, '/', 1)));
    create policy "add own bills" on storage.objects for insert to authenticated
      with check (bucket_id = 'bills' and exists (select 1 from public.members m where m.user_id = (select auth.uid()) and m.kitchen_id::text = split_part(name, '/', 1)));
  end if;
end $$;
