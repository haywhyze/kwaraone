-- An in-progress event has an officer-written title. Previous stages stay readable.
alter table public.report_events add column stage_label text check (
	stage_label is null or (
		actor = 'officer' and kind = 'in_progress' and length(stage_label) between 1 and 72
		and stage_label !~ '[[:cntrl:]]' and stage_label ~ '[^[:space:]]'
		and lower(btrim(stage_label)) not in ('fixed', 'reopened', 'filed')
	)
);

-- Check the version the officer actually saw, including for consecutive in-progress
-- entries. An old tab must not close a newly disputed report or overwrite another update.
drop function public.officer_act(text, text, text, text, text);
create function public.officer_act(
	p_code text, p_office text, p_action text, p_note text, p_media_url text,
	p_stage text, p_expected_at timestamptz
)
returns public.reports language plpgsql security invoker set search_path = '' as $$
declare
	r public.reports;
	v_note text := nullif(btrim(p_note), '');
	v_stage text := nullif(btrim(p_stage), '');
	v_time timestamptz;
begin
	select * into r from public.reports where code = upper(p_code) for update;
	if r.id is null or p_office is null or r.office is distinct from p_office then
		raise exception 'Report not found for this office.' using errcode = 'P0002';
	end if;
	if r.status = 'fixed' or r.updated_at is distinct from p_expected_at then
		raise exception 'This report has changed. Check the latest update.';
	end if;
	if p_action is null or p_action not in ('in_progress', 'fixed')
		or (p_action = 'in_progress') <> (v_stage is not null) then
		raise exception 'Enter a progress update or mark the report fixed.';
	end if;
	if length(v_note) > 500 then raise exception 'Please shorten the note.'; end if;

	v_time := greatest(clock_timestamp(), r.updated_at + interval '1 microsecond');
	update public.reports set status = p_action, updated_at = v_time,
		seen_at = coalesce(seen_at, v_time),
		fixed_at = case when p_action = 'fixed' then v_time end,
		fix_note = case when p_action = 'fixed' then v_note end,
		fix_photo_url = case when p_action = 'fixed' and p_media_url like '%.jpg' then p_media_url end
	where id = r.id returning * into r;

	insert into public.report_events (report_id, actor, kind, stage_label, text, media_url, created_at)
	values (r.id, 'officer', p_action, v_stage, v_note, p_media_url, v_time);
	if p_action = 'fixed' then
		insert into public.report_events (report_id, actor, kind, text, created_at)
		values (r.id, 'agent', 'replied',
			format('%s marked this problem fixed. Still a problem? Open this page in the browser you reported from to dispute the fix.', r.office), v_time);
	end if;
	return r;
end;
$$;
revoke execute on function public.officer_act(text,text,text,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.officer_act(text,text,text,text,text,text,timestamptz) to service_role;
