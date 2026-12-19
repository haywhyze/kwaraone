-- Browser sessions are private. A follow contributes to the shared report, but
-- does not grant the reporter's right to dispute a fix or post a chat reply.
create table public.report_followers (
	report_id uuid not null references public.reports(id) on delete cascade,
	resident_session text not null check (btrim(resident_session) <> ''),
	after_event bigint not null,
	evidence_added boolean not null default false,
	primary key (report_id, resident_session)
);
create index report_followers_session_idx on public.report_followers (resident_session);
alter table public.report_followers enable row level security;
revoke all on public.report_followers from public, anon, authenticated;
grant select, insert, update on public.report_followers to service_role;

-- Join this exact code, even when other reports are nearby. The same report
-- lock serialises follows with filings, officer updates, fixes and disputes.
-- Like on_report_event, only this service-only routine needs realtime.send.
create function public.follow_report(p_code text, p_session text)
returns void language plpgsql security definer set search_path = '' as $$
declare
	r public.reports;
begin
	if nullif(btrim(p_session), '') is null then
		raise exception 'A browser session is required.' using errcode = '42501';
	end if;
	select * into r from public.reports where code = upper(p_code) for update;
	if r.id is null then raise exception 'No report with that code.' using errcode = 'P0002'; end if;
	if exists (select from public.report_followers where report_id = r.id and resident_session = p_session) then return; end if;
	if r.status = 'fixed' then raise exception 'This report has already been fixed.'; end if;

	insert into public.report_followers(report_id, resident_session, after_event)
	select r.id, p_session, coalesce(max(id), 0) from public.report_events where report_id = r.id;

	-- A filer may opt in to the feed without counting their report or evidence twice.
	if exists (select from public.report_private where report_id = r.id and reporter_session = p_session) then
		perform realtime.send(jsonb_build_object('code', r.code), 'changed', 'rep:' || r.code, false);
		return;
	end if;

	-- Keep updated_at (the version of the work the officer saw) intact. Joining
	-- must not discard an open officer draft or invalidate an in-flight update.
	update public.reports set report_count = report_count + 1 where id = r.id returning * into r;
	insert into public.report_events(report_id, actor, kind, text)
	values (r.id, 'agent', 'merged', format('Another resident reported the same problem. %s reports now.', r.report_count));
end;
$$;

-- Return only a count and this browser's permissions, never a list of residents.
create function public.report_follow_state(p_code text, p_session text)
returns jsonb language sql stable security invoker set search_path = '' as $$
	select jsonb_build_object(
		'follower_count', count(*),
		'following', count(*) filter (where f.resident_session = p_session) > 0,
		'can_attach', count(*) filter (where f.resident_session = p_session and not f.evidence_added) > 0
	)
	from public.report_followers f join public.reports r on r.id = f.report_id
	where r.code = upper(p_code);
$$;

create function public.follower_evidence(p_code text, p_session text, p_media_url text)
returns void language plpgsql security invoker set search_path = '' as $$
declare
	r public.reports;
begin
	select * into r from public.reports where code = upper(p_code) for update;
	if r.status = 'fixed' then raise exception 'This report has already been fixed.'; end if;
	if nullif(btrim(p_media_url), '') is null then raise exception 'Add a photo or video.'; end if;
	if exists (select from public.report_private where report_id = r.id and reporter_session = p_session) then
		raise exception 'Use your original filing.' using errcode = '42501';
	end if;
	update public.report_followers set evidence_added = true
	where report_id = r.id and resident_session = p_session and not evidence_added;
	if not found then raise exception 'Cannot add evidence to this report.' using errcode = '42501'; end if;
	insert into public.report_events(report_id, actor, kind, media_url)
	values (r.id, 'resident', 'evidence', p_media_url);
end;
$$;

-- The existing timeline doubles as the durable inbox. Every officer event
-- after joining is included, even multiple updates with the same status.
create function public.followed_reports(p_session text)
returns jsonb language sql stable security invoker set search_path = '' as $$
	select coalesce(jsonb_agg(jsonb_build_object(
		'code', r.code, 'summary', r.summary, 'is_sample', r.is_sample,
		'updates', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', e.id, 'kind', e.kind, 'stage_label', e.stage_label, 'created_at', e.created_at,
				'note', e.text, 'has_media', e.media_url is not null
			) order by e.id desc)
			from public.report_events e where e.report_id = r.id and e.id > f.after_event
				and (e.actor = 'officer' or e.kind = 'reopened')
		), '[]'::jsonb)
	) order by r.updated_at desc, r.code), '[]'::jsonb)
	from public.report_followers f join public.reports r on r.id = f.report_id
	where f.resident_session = p_session;
$$;

revoke execute on function public.follow_report(text,text), public.report_follow_state(text,text),
	public.follower_evidence(text,text,text), public.followed_reports(text) from public, anon, authenticated;
grant execute on function public.follow_report(text,text), public.report_follow_state(text,text),
	public.follower_evidence(text,text,text), public.followed_reports(text) to service_role;
