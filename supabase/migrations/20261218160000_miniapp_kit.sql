-- Mini-app kit: providers, offerings, requests and their activity log, plus one
-- function that moves a request through its workflow. Design ref: system design §18.
--
-- Access:
--   anon/authenticated read providers and offerings only.
--   requests, request_events and miniapp_transitions have no anon policy: server routes
--   read and write them with the service role, so resident_session never reaches a browser.
--   Live updates go out as Realtime broadcast pings ({code, status}) on public topics
--   'req:<code>' and 'prov:<provider_id>'; pages refetch through server routes on a ping.

create table public.providers (
	id uuid primary key default gen_random_uuid(),
	miniapp text not null,
	name text not null,
	area text,
	lat double precision,
	lng double precision,
	contact_label text,
	verified boolean not null default false,
	is_sample boolean not null default false,
	created_at timestamptz not null default now()
);
create index providers_miniapp_idx on public.providers (miniapp);

create table public.offerings (
	id uuid primary key default gen_random_uuid(),
	provider_id uuid not null references public.providers (id) on delete cascade,
	miniapp text not null,
	title text not null,
	price_min numeric,
	price_max numeric,
	unit text,
	attributes jsonb not null default '{}'::jsonb,
	is_sample boolean not null default false,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);
create index offerings_provider_idx on public.offerings (provider_id);
create index offerings_miniapp_idx on public.offerings (miniapp);

-- The workflow of every mini app, generated from src/lib/miniapps.ts
-- (node scripts/miniapps-sql.ts > supabase/miniapps.sql, then apply it).
create table public.miniapp_transitions (
	miniapp text not null,
	action text not null,
	from_state text not null,
	to_state text not null,
	by_role text not null check (by_role in ('resident', 'provider', 'agent')),
	label text not null,
	primary key (miniapp, action, from_state, by_role)
);

create table public.requests (
	id uuid primary key default gen_random_uuid(),
	code text not null unique,
	miniapp text not null,
	provider_id uuid not null references public.providers (id),
	offering_id uuid references public.offerings (id) on delete set null,
	resident_session text not null,
	status text not null,
	quote_amount numeric,
	scheduled_at timestamptz,
	attributes jsonb not null default '{}'::jsonb,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);
create index requests_provider_idx on public.requests (provider_id, status);
create index requests_resident_idx on public.requests (resident_session);
create index requests_open_idx on public.requests (updated_at) where status not in ('done', 'reviewed', 'declined', 'cancelled');

create table public.request_events (
	id uuid primary key default gen_random_uuid(),
	request_id uuid not null references public.requests (id) on delete cascade,
	created_at timestamptz not null default now(),
	actor text not null check (actor in ('agent', 'provider', 'resident')),
	kind text not null,
	text text
);
create index request_events_request_idx on public.request_events (request_id, created_at);

alter table public.providers enable row level security;
alter table public.offerings enable row level security;
alter table public.miniapp_transitions enable row level security;
alter table public.requests enable row level security;
alter table public.request_events enable row level security;

create policy "providers are readable" on public.providers for select to anon, authenticated using (true);
create policy "offerings are readable" on public.offerings for select to anon, authenticated using (true);

-- ---- Live pings ----

create or replace function public.ping_request(p_request public.requests)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	perform realtime.send(
		jsonb_build_object('code', p_request.code, 'status', p_request.status),
		'changed', 'req:' || p_request.code, false);
	perform realtime.send(
		jsonb_build_object('code', p_request.code, 'status', p_request.status),
		'changed', 'prov:' || p_request.provider_id::text, false);
end;
$$;

create or replace function public.on_request_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	r public.requests;
begin
	select * into r from public.requests where id = new.request_id;
	perform public.ping_request(r);
	return new;
end;
$$;

create trigger request_events_ping after insert on public.request_events
	for each row execute function public.on_request_event();

create or replace function public.on_offering_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	perform realtime.send(
		jsonb_build_object('offering', coalesce(new.id, old.id)),
		'offerings', 'prov:' || coalesce(new.provider_id, old.provider_id)::text, false);
	return coalesce(new, old);
end;
$$;

create trigger offerings_ping after insert or update or delete on public.offerings
	for each row execute function public.on_offering_change();

-- ---- Workflow ----

-- Creates a request in the mini app's first state ('requested') and logs it.
create or replace function public.create_request(
	p_miniapp text,
	p_provider_id uuid,
	p_resident_session text,
	p_actor text,
	p_details text,
	p_offering_id uuid default null,
	p_attributes jsonb default '{}'::jsonb,
	p_scheduled_at timestamptz default null
)
returns public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
	r public.requests;
	v_code text;
begin
	if not exists (select 1 from public.providers where id = p_provider_id and miniapp = p_miniapp) then
		raise exception 'provider % is not in mini app %', p_provider_id, p_miniapp using errcode = 'P0001';
	end if;
	if p_offering_id is not null
		and not exists (select 1 from public.offerings where id = p_offering_id and provider_id = p_provider_id) then
		raise exception 'offering % does not belong to provider %', p_offering_id, p_provider_id using errcode = 'P0001';
	end if;

	loop
		v_code := 'RQ-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
		exit when not exists (select 1 from public.requests where code = v_code);
	end loop;

	insert into public.requests (code, miniapp, provider_id, offering_id, resident_session, status, scheduled_at, attributes)
	values (v_code, p_miniapp, p_provider_id, p_offering_id, p_resident_session, 'requested', p_scheduled_at,
		coalesce(p_attributes, '{}'::jsonb) || jsonb_build_object('details', p_details))
	returning * into r;

	insert into public.request_events (request_id, actor, kind, text)
	values (r.id, p_actor, 'requested', p_details);
	return r;
end;
$$;

-- Moves a request along one allowed transition and logs it, in one transaction.
--   p_to     target state
--   p_actor  who did it ('agent' | 'provider' | 'resident'), written to request_events
--   p_as     whose permission is checked (defaults to p_actor); the agent acting for a
--            resident passes actor 'agent', as 'resident'
-- Refuses any move the mini app's transition table doesn't allow.
create or replace function public.move_request(
	p_code text,
	p_to text,
	p_actor text,
	p_note text default null,
	p_as text default null,
	p_amount numeric default null,
	p_scheduled_at timestamptz default null
)
returns public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
	r public.requests;
	t public.miniapp_transitions;
	v_as text := coalesce(p_as, p_actor);
begin
	if p_actor not in ('agent', 'provider', 'resident') or v_as not in ('agent', 'provider', 'resident') then
		raise exception 'unknown actor % / role %', p_actor, v_as using errcode = 'P0001';
	end if;
	-- Only the agent may act on someone else's behalf.
	if p_actor <> 'agent' and v_as <> p_actor then
		raise exception '% cannot act as %', p_actor, v_as using errcode = 'P0001';
	end if;

	select * into r from public.requests where code = p_code for update;
	if not found then
		raise exception 'no request %', p_code using errcode = 'P0002';
	end if;

	select * into t from public.miniapp_transitions
	where miniapp = r.miniapp and from_state = r.status and to_state = p_to and by_role = v_as
	limit 1;
	if not found then
		raise exception 'move not allowed: % cannot move % from % to %', v_as, p_code, r.status, p_to using errcode = 'P0001';
	end if;

	update public.requests
	set status = p_to,
		quote_amount = coalesce(p_amount, quote_amount),
		scheduled_at = coalesce(p_scheduled_at, scheduled_at),
		updated_at = now()
	where id = r.id
	returning * into r;

	insert into public.request_events (request_id, actor, kind, text)
	values (r.id, p_actor, t.action,
		concat_ws(' · ', t.label,
			case when p_amount is not null then '₦' || to_char(p_amount, 'FM999,999,999,990') end,
			case when p_scheduled_at is not null then 'for ' || to_char(p_scheduled_at at time zone 'Africa/Lagos', 'Dy DD Mon HH24:MI') end,
			nullif(trim(p_note), '')));
	return r;
end;
$$;

-- Workflow functions are for the server (service role) only.
revoke execute on function public.create_request(text, uuid, text, text, text, uuid, jsonb, timestamptz) from public, anon, authenticated;
revoke execute on function public.move_request(text, text, text, text, text, numeric, timestamptz) from public, anon, authenticated;
revoke execute on function public.ping_request(public.requests) from public, anon, authenticated;
revoke execute on function public.on_request_event() from public, anon, authenticated;
revoke execute on function public.on_offering_change() from public, anon, authenticated;
