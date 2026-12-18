-- Lesson teachers mini app ('tutor').
--
-- 1. request_events.data: structured details for an event (a lesson's date, note and homework).
-- 2. move_request() takes an optional p_action. A mini app can have several moves between the
--    same two states (tutor: lesson_held, lesson_missed and reschedule are all active -> active),
--    so the caller names the action and the log records the right one. Existing calls, which
--    don't pass it, behave as before. New parameters go last so positional calls still work.
-- 3. record_lesson(): marks one lesson held or missed, moves the request and sets the next
--    lesson time, in one transaction. Refuses a second mark for the same lesson date.

alter table public.request_events add column data jsonb;

drop function public.move_request(text, text, text, text, text, numeric, timestamptz);

create function public.move_request(
	p_code text,
	p_to text,
	p_actor text,
	p_note text default null,
	p_as text default null,
	p_amount numeric default null,
	p_scheduled_at timestamptz default null,
	p_action text default null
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
		and (p_action is null or action = p_action)
	order by action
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

-- Marks one lesson held or missed for the provider who owns the request.
--   p_lesson_date  the lesson's date in Lagos time
--   p_next         the next lesson's start, written to requests.scheduled_at
create function public.record_lesson(
	p_code text,
	p_provider_id uuid,
	p_actor text,
	p_held boolean,
	p_lesson_date date,
	p_next timestamptz default null,
	p_note text default null,
	p_homework text default null
)
returns public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
	r public.requests;
	t public.miniapp_transitions;
	v_action text := case when p_held then 'lesson_held' else 'lesson_missed' end;
	v_note text := left(nullif(trim(coalesce(p_note, '')), ''), 500);
	v_homework text := left(nullif(trim(coalesce(p_homework, '')), ''), 300);
begin
	if p_actor not in ('agent', 'provider') then
		raise exception 'only the provider or the agent acting for them can mark a lesson' using errcode = 'P0001';
	end if;

	select * into r from public.requests where code = p_code and provider_id = p_provider_id for update;
	if not found then
		raise exception 'no request % for this teacher', p_code using errcode = 'P0002';
	end if;

	select * into t from public.miniapp_transitions
	where miniapp = r.miniapp and action = v_action and from_state = r.status and by_role = 'provider';
	if not found then
		raise exception 'cannot mark a lesson on % while it is %', p_code, r.status using errcode = 'P0001';
	end if;

	if exists (
		select 1 from public.request_events
		where request_id = r.id and kind in ('lesson_held', 'lesson_missed') and data ->> 'lesson_date' = p_lesson_date::text
	) then
		raise exception 'the lesson on % is already marked', to_char(p_lesson_date, 'Dy DD Mon') using errcode = 'P0001';
	end if;

	update public.requests
	set status = t.to_state,
		scheduled_at = coalesce(p_next, scheduled_at),
		updated_at = now()
	where id = r.id
	returning * into r;

	insert into public.request_events (request_id, actor, kind, text, data)
	values (r.id, p_actor, v_action,
		concat_ws(' · ',
			t.label || ' (' || to_char(p_lesson_date, 'Dy DD Mon') || ')',
			'Note: ' || v_note,
			'Homework: ' || v_homework),
		jsonb_strip_nulls(jsonb_build_object('lesson_date', p_lesson_date, 'note', v_note, 'homework', v_homework)));
	return r;
end;
$$;

revoke execute on function public.move_request(text, text, text, text, text, numeric, timestamptz, text) from public, anon, authenticated;
revoke execute on function public.record_lesson(text, uuid, text, boolean, date, timestamptz, text, text) from public, anon, authenticated;
