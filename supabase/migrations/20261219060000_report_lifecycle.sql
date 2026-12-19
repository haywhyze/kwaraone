-- "new" means filed, not acknowledged. "seen" remains valid for historical and sample rows.
alter table public.reports
	drop constraint reports_status_check,
	add constraint reports_status_check check (status in
		('new', 'seen', 'received', 'investigating', 'confirmed', 'in_progress', 'fixed', 'reopened')),
	add column reopened_at timestamptz;

alter table public.report_events
	drop constraint report_events_kind_check,
	add constraint report_events_kind_check check (kind in
		('filed', 'routed', 'merged', 'notified', 'chased', 'seen', 'replied',
		 'received', 'investigating', 'confirmed', 'in_progress', 'fixed', 'reopened', 'evidence')),
	add column media_url text;

-- Preserve old fix photos even after a dispute clears the current fix.
update public.report_events e set media_url = r.fix_photo_url
from public.reports r where r.id = e.report_id and e.kind = 'fixed' and r.fix_photo_url is not null;

-- One initial attachment per filing, including when several residents share a code.
alter table public.report_private add column evidence_added boolean not null default false;

update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp','video/mp4','video/webm']
where id = 'report-photos';

-- Replace the old fast path to fixed. Only the server supplies the signed-in office.
drop function public.officer_act(text, text, text, text, text);
create function public.officer_act(p_code text, p_office text, p_action text, p_note text, p_media_url text)
returns public.reports language plpgsql security invoker set search_path = '' as $$
declare
	r public.reports;
	v_note text := nullif(btrim(p_note), '');
	v_next text;
begin
	select * into r from public.reports where code = upper(p_code) for update;
	if r.id is null or p_office is null or r.office is distinct from p_office then
		raise exception 'Report not found for this office.' using errcode = 'P0002';
	end if;
	v_next := case r.status
		when 'new' then 'received'
		when 'reopened' then 'received'
		when 'seen' then 'investigating'
		when 'received' then 'investigating'
		when 'investigating' then 'confirmed'
		when 'confirmed' then 'in_progress'
		when 'in_progress' then 'fixed'
	end;
	if v_next is null or p_action is distinct from v_next then
		raise exception 'This stage has changed. Check the latest update.';
	end if;
	if length(v_note) > 500 then raise exception 'Please shorten the note.'; end if;

	update public.reports set status = p_action, updated_at = now(),
		seen_at = coalesce(seen_at, now()),
		fixed_at = case when p_action = 'fixed' then now() end,
		fix_note = case when p_action = 'fixed' then v_note end,
		fix_photo_url = case when p_action = 'fixed' and p_media_url like '%.jpg' then p_media_url end
	where id = r.id returning * into r;

	-- The existing insert trigger pings both rep:<code> and officer after commit.
	insert into public.report_events (report_id, actor, kind, text, media_url)
	values (r.id, 'officer', p_action, v_note, p_media_url);
	if p_action = 'fixed' then
		insert into public.report_events (report_id, actor, kind, text)
		values (r.id, 'agent', 'replied',
			format('%s marked this problem fixed. Still a problem? Open this page in the browser you reported from to dispute the fix.', r.office));
	end if;
	return r;
end;
$$;

-- The same session check applies to every reporter, including merged filings.
-- A dispute refers to a specific fix, so a delayed submission cannot undo a later repair.
create function public.resident_evidence(
	p_code text, p_session text, p_action text, p_note text, p_media_url text, p_fixed_at timestamptz
)
returns void language plpgsql security invoker set search_path = '' as $$
declare
	r public.reports;
	v_note text := nullif(btrim(p_note), '');
	filing public.report_private;
begin
	select * into r from public.reports where code = upper(p_code) for update;
	select * into filing from public.report_private
	where report_id = r.id and reporter_session = p_session order by created_at desc, id limit 1;
	if filing.id is null then raise exception 'Only a reporter can do this.' using errcode = '42501'; end if;
	if coalesce(btrim(p_media_url), '') = '' then raise exception 'Add a photo or video.'; end if;
	if p_action = 'dispute' then
		if r.status <> 'fixed' or p_fixed_at is null or r.fixed_at is distinct from p_fixed_at then
			raise exception 'This fix is no longer current.';
		end if;
		if v_note is null or v_note !~ '[^[:space:]]' or length(v_note) > 500 then
			raise exception 'Explain what is still wrong in 500 characters or less.';
		end if;
		update public.reports set status = 'reopened', updated_at = now(), reopened_at = now(),
			seen_at = null, fixed_at = null, fix_note = null, fix_photo_url = null where id = r.id;
		insert into public.report_events (report_id, actor, kind, text, media_url)
		values (r.id, 'resident', 'reopened', v_note, p_media_url);
	elsif p_action = 'attach' then
		if r.status = 'fixed' or filing.evidence_added then raise exception 'Cannot attach evidence to this filing.'; end if;
		update public.report_private set evidence_added = true where id = filing.id;
		insert into public.report_events (report_id, actor, kind, media_url)
		values (r.id, 'resident', 'evidence', p_media_url);
	else
		raise exception 'Unknown action.';
	end if;
end;
$$;

-- A reopened report starts a fresh reminder clock. Count one reminder per dispute cycle.
create or replace function public.chase_reports(p_minutes integer)
returns setof text language sql security invoker set search_path = '' as $$
	with due as (
		select r.id, r.office, 1 + (select count(*)::int from public.report_events e
			where e.report_id = r.id and e.kind = 'reopened') as cycle
		from public.reports r
		where r.status in ('new', 'reopened')
			and coalesce(r.reopened_at, r.created_at) < now() - make_interval(mins => p_minutes)
	), inserted as (
		insert into public.report_events (report_id, actor, kind, text, chase_no)
		select d.id, 'agent', 'chased',
			format('Reminder sent to %s: still not seen after %s minutes.', coalesce(d.office, 'the office'), p_minutes),
			d.cycle
		from due d where not exists (select 1 from public.report_events e where e.report_id = d.id and e.chase_no = d.cycle)
		limit 50
		on conflict (report_id, chase_no) where chase_no is not null do nothing
		returning report_id
	)
	select r.code from inserted i join public.reports r on r.id = i.report_id;
$$;

revoke execute on function public.officer_act(text,text,text,text,text),
	public.resident_evidence(text,text,text,text,text,timestamptz), public.chase_reports(integer)
	from public, anon, authenticated;
-- Older installs can lack the server grant once file_report's PUBLIC grant is revoked.
grant execute on function public.file_report(text,text,text,text,text,text,boolean),
	public.officer_act(text,text,text,text,text),
	public.resident_evidence(text,text,text,text,text,timestamptz), public.chase_reports(integer)
	to service_role;
