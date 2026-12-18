-- Job 1b: officer view, follow-ups and the reply to the resident.

-- A chase is numbered per report; the unique key means two follow-up runs at once write one chase.
alter table public.report_events add column chase_no integer;
create unique index report_events_chase_key on public.report_events (report_id, chase_no) where chase_no is not null;

alter table public.reports add column fix_photo_url text;

-- Fix photos are public, like the report itself. Uploads go through the server (service role) only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-photos', 'report-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Every log line also pings the officer view, which refetches through /api/officer.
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
	perform realtime.send(
		jsonb_build_object('code', r.code, 'kind', new.kind),
		'changed', 'officer', false);
	return new;
end;
$$;

-- Reports still 'new' after p_minutes with no chase yet get chase 1. Returns the codes chased.
create or replace function public.chase_reports(p_minutes integer)
returns setof text
language sql
security definer
set search_path = ''
as $$
	with inserted as (
		insert into public.report_events (report_id, actor, kind, text, chase_no)
		select r.id, 'agent', 'chased',
			format('Reminder sent to %s: still not seen after %s minutes.', coalesce(r.office, 'the office'), p_minutes),
			1
		from public.reports r
		where r.status = 'new'
			and r.created_at < now() - make_interval(mins => p_minutes)
			and not exists (select 1 from public.report_events e where e.report_id = r.id and e.kind = 'chased')
		limit 50
		on conflict (report_id, chase_no) where chase_no is not null do nothing
		returning report_id
	)
	select r.code from inserted i join public.reports r on r.id = i.report_id;
$$;

-- An officer marks a report seen or fixed. Fixed also writes the reply to the resident, in the
-- same transaction, so the resident's page shows it as soon as the status changes.
create or replace function public.officer_act(
	p_code text,
	p_office text,
	p_action text,
	p_note text default null,
	p_photo_url text default null
)
returns public.reports
language plpgsql
security definer
set search_path = ''
as $$
declare
	r public.reports;
	v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
	select * into r from public.reports where code = upper(p_code) for update;
	if r.id is null then
		raise exception 'no report %', p_code using errcode = 'P0002';
	end if;
	if r.office is distinct from p_office then
		raise exception 'report % is not on the list for %', r.code, p_office using errcode = 'P0001';
	end if;

	if p_action = 'seen' then
		if r.status <> 'new' then
			raise exception 'report % is already %', r.code, r.status using errcode = 'P0001';
		end if;
		update public.reports set status = 'seen', seen_at = now(), updated_at = now()
		where id = r.id returning * into r;
		insert into public.report_events (report_id, actor, kind, text)
		values (r.id, 'officer', 'seen', concat_ws(' ', format('Seen by %s.', r.office), v_note));
	elsif p_action = 'fixed' then
		if r.status = 'fixed' then
			raise exception 'report % is already fixed', r.code using errcode = 'P0001';
		end if;
		update public.reports
		set status = 'fixed', fixed_at = now(), seen_at = coalesce(seen_at, now()), updated_at = now(),
			fix_note = v_note, fix_photo_url = coalesce(p_photo_url, fix_photo_url)
		where id = r.id returning * into r;
		insert into public.report_events (report_id, actor, kind, text)
		values (r.id, 'officer', 'fixed', concat_ws(' ', format('Marked fixed by %s.', r.office), v_note, case when p_photo_url is not null then 'Photo added.' end));
		insert into public.report_events (report_id, actor, kind, text)
		values (r.id, 'agent', 'replied',
			concat_ws(' ',
				format('Your %s report at %s has been marked fixed by %s.', r.category, coalesce(r.area, 'your area'), r.office),
				case when v_note is not null then format('Their note: "%s".', v_note) end,
				'If it is not fixed, reply in the chat with the code ' || r.code || '.'));
	else
		raise exception 'unknown action %', p_action using errcode = 'P0001';
	end if;
	return r;
end;
$$;

revoke execute on function public.chase_reports(integer) from public, anon, authenticated;
revoke execute on function public.officer_act(text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.on_report_event() from public, anon, authenticated;
