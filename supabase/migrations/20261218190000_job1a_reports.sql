-- Job 1a: report a problem. Filed, routed, merged and pinned (system design §4 and §5).
-- reports holds public fields only, so the map can read and stream it with the anon key.
-- What the resident typed and their session live in report_private, which the browser can never read.

create table public.offices (
	id uuid primary key default gen_random_uuid(),
	category text not null check (category in ('road', 'drainage', 'waste', 'power', 'water', 'security', 'other')),
	lga text not null,
	name text not null,
	desk text,
	source text,
	source_url text,
	checked_on date,
	unique (category, lga)
);

create table public.reports (
	id uuid primary key default gen_random_uuid(),
	code text not null unique,
	category text not null check (category in ('road', 'drainage', 'waste', 'power', 'water', 'security', 'other')),
	summary text not null,
	area text,
	lat double precision,
	lng double precision,
	lga text,
	office_id uuid references public.offices (id),
	office text,
	status text not null default 'new' check (status in ('new', 'seen', 'in_progress', 'fixed')),
	report_count integer not null default 1,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	seen_at timestamptz,
	fixed_at timestamptz,
	fix_note text,
	is_sample boolean not null default false
);
create index reports_open_idx on public.reports (category, created_at desc) where status <> 'fixed';

-- One row per filing, so a merged report keeps every resident's words and session.
create table public.report_private (
	id uuid primary key default gen_random_uuid(),
	report_id uuid not null references public.reports (id) on delete cascade,
	raw_text text not null,
	landmark text,
	area_text text,
	reporter_session text not null,
	created_at timestamptz not null default now()
);
create index report_private_report_idx on public.report_private (report_id);
create index report_private_session_idx on public.report_private (reporter_session);

create table public.report_events (
	id bigint generated always as identity primary key,
	report_id uuid not null references public.reports (id) on delete cascade,
	created_at timestamptz not null default now(),
	actor text not null check (actor in ('agent', 'officer', 'resident')),
	kind text not null check (kind in ('filed', 'routed', 'merged', 'notified', 'chased', 'seen', 'fixed', 'replied')),
	text text
);
create index report_events_report_idx on public.report_events (report_id, created_at);

alter table public.offices enable row level security;
alter table public.reports enable row level security;
alter table public.report_private enable row level security;
alter table public.report_events enable row level security;

-- Offices and reports are public. report_private and report_events have no policies: server routes only.
create policy "offices are public" on public.offices for select to anon, authenticated using (true);
create policy "reports are public" on public.reports for select to anon, authenticated using (true);

-- New pins and count changes reach /map without a refresh.
alter publication supabase_realtime add table public.reports;

-- A small change signal for /r/[code]: the page refetches through /api/r/[code].
create or replace function public.on_report_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	r public.reports;
begin
	select * into r from public.reports where id = new.report_id;
	perform realtime.send(
		jsonb_build_object('code', r.code, 'status', r.status, 'count', r.report_count),
		'changed', 'rep:' || r.code, false);
	return new;
end;
$$;

create trigger report_events_ping after insert on public.report_events
	for each row execute function public.on_report_event();

-- "Gaa-Akanbi's" -> "gaa akanbi"
create or replace function public.norm_place(p text)
returns text
language sql
immutable
set search_path = ''
as $$
	select trim(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', ' ', 'g'));
$$;

-- The best area named in the text, by name or alias: the whole text first, then the longest
-- name or alias found as whole words inside it. Ties go to everyday areas over markets over
-- wards, then to areas with a map position.
create or replace function public.match_area(p_text text)
returns setof public.areas
language sql
stable
set search_path = ''
as $$
	with input as (select public.norm_place(p_text) as t),
	labels as (
		select a, public.norm_place(l) as term
		from public.areas a, unnest(array_prepend(a.name, a.aliases)) as l
	),
	scored as (
		select (labels.a).*, labels.term,
			case
				when replace(labels.term, ' ', '') = replace(input.t, ' ', '') then 1000 + length(labels.term)
				when (' ' || input.t || ' ') like ('% ' || labels.term || ' %') then length(labels.term)
				else 0
			end as score
		from labels, input
		where input.t <> '' and labels.term <> ''
	)
	select name, lga, lat, lng, kind, aliases, osm_ref
	from scored
	where score > 0
	order by score desc,
		case kind when 'area' then 0 when 'market' then 1 else 2 end,
		(lat is null),
		name
	limit 1;
$$;

create or replace function public.metres_between(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision
language sql
immutable
set search_path = ''
as $$
	select 6371000 * 2 * asin(sqrt(
		power(sin(radians(lat2 - lat1) / 2), 2)
		+ cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

-- File one report in one transaction: match the area, pick the office, merge with an open
-- report of the same category nearby from the last 7 days or insert a new one, and log each step.
-- Returns {ok:false, need_area:true} when the area can't be placed, so the agent asks one follow-up.
create or replace function public.file_report(
	p_category text,
	p_area_text text,
	p_landmark text,
	p_summary text,
	p_raw_text text,
	p_session text,
	p_is_sample boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	a public.areas;
	o public.offices;
	r public.reports;
	v_code text;
	v_merged boolean := false;
	v_place text;
begin
	if p_category not in ('road', 'drainage', 'waste', 'power', 'water', 'security', 'other') then
		raise exception 'unknown category %', p_category using errcode = 'P0001';
	end if;
	if coalesce(trim(p_summary), '') = '' or coalesce(trim(p_raw_text), '') = '' or coalesce(trim(p_session), '') = '' then
		raise exception 'summary, raw text and session are required' using errcode = 'P0001';
	end if;

	-- a. The area, from what they wrote as the area, else the landmark.
	select * into a from public.match_area(p_area_text);
	if a.name is null and p_landmark is not null then
		select * into a from public.match_area(p_landmark);
	end if;
	if a.name is null then
		return jsonb_build_object('ok', false, 'need_area', true, 'area_text', p_area_text);
	end if;

	-- b. The office for this category and local government (the same office covers every LGA in
	-- the notes, so an area without an LGA still gets its category's office).
	select * into o from public.offices where category = p_category and lga = a.lga;
	if o.id is null then
		select * into o from public.offices where category = p_category order by lga limit 1;
	end if;
	if o.id is null then
		select * into o from public.offices where category = 'other' order by lga limit 1;
	end if;

	-- c. Same problem nearby? One filing at a time per category and area, so two at once still merge.
	perform pg_advisory_xact_lock(hashtext('report:' || p_category || ':' || a.name));
	select * into r
	from public.reports x
	where x.category = p_category
		and x.status <> 'fixed'
		and x.is_sample = p_is_sample
		and x.created_at > now() - interval '7 days'
		and (x.area = a.name
			or (x.lat is not null and a.lat is not null
				and public.metres_between(x.lat, x.lng, a.lat, a.lng) <= 150))
	order by x.created_at desc
	limit 1
	for update;

	v_place := a.name || coalesce(', ' || nullif(trim(p_landmark), ''), '');

	if r.id is not null then
		v_merged := true;
		update public.reports set report_count = report_count + 1, updated_at = now()
		where id = r.id returning * into r;
		insert into public.report_private (report_id, raw_text, landmark, area_text, reporter_session)
		values (r.id, p_raw_text, p_landmark, p_area_text, p_session);
		insert into public.report_events (report_id, actor, kind, text)
		values (r.id, 'agent', 'merged',
			format('Another resident reported the same problem (%s). %s reports now.', v_place, r.report_count));
	else
		loop
			v_code := 'KW-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
			exit when not exists (select 1 from public.reports where code = v_code);
		end loop;
		insert into public.reports (code, category, summary, area, lat, lng, lga, office_id, office, is_sample)
		values (v_code, p_category, trim(p_summary), a.name, a.lat, a.lng, a.lga, o.id, o.name, p_is_sample)
		returning * into r;
		insert into public.report_private (report_id, raw_text, landmark, area_text, reporter_session)
		values (r.id, p_raw_text, p_landmark, p_area_text, p_session);
		-- d. One row per step.
		insert into public.report_events (report_id, actor, kind, text) values
			(r.id, 'agent', 'filed', format('%s (%s)', r.summary, v_place)),
			(r.id, 'agent', 'routed', format('Routed to %s, the %s office for %s', o.name, p_category, coalesce(a.lga, 'Ilorin'))),
			(r.id, 'agent', 'notified', format('Added to %s''s list in KwaraOne. The office has not confirmed seeing it yet.', o.name));
	end if;

	return jsonb_build_object(
		'ok', true,
		'merged', v_merged,
		'code', r.code,
		'category', r.category,
		'summary', r.summary,
		'area', r.area,
		'lga', r.lga,
		'office', r.office,
		'office_source', o.source,
		'general_office', o.category = 'other',
		'report_count', r.report_count,
		'status', r.status,
		'pinned', r.lat is not null
	);
end;
$$;

revoke execute on function public.file_report(text, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.match_area(text) from public, anon, authenticated;
revoke execute on function public.on_report_event() from public, anon, authenticated;
