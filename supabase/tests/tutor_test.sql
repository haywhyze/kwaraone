-- Lesson teachers ('tutor') test: run against the database after the tutor migration,
-- supabase/miniapps.sql and supabase/seed/tutors.sql. Walks a booking through its workflow,
-- marks lessons with record_lesson(), checks refused moves, then deletes what it made.
-- Raises an exception on the first failure; returns one row per check on success.
create temp table if not exists _tutor_test (step int, check_name text, result text);
truncate _tutor_test;

do $$
declare
	v_teacher uuid;
	v_other uuid;
	r public.requests;
	e public.request_events;
	n int := 0;
	refused boolean;
begin
	select id into v_teacher from public.providers where miniapp = 'tutor' and name = 'Mrs Kemi A.';
	select id into v_other from public.providers where miniapp = 'tutor' and name = 'Mr Tunde O.';
	if v_teacher is null or v_other is null then raise exception 'FAIL: tutor seed missing'; end if;

	r := public.create_request('tutor', v_teacher, 'tutor-test-session', 'agent', 'Test: Maths lessons for Tobi (SS2), Tue 16:00, Thu 16:00', null,
		'{"student_first_name":"Tobi","subject":"Maths","level":"SS2","day_time":"Tue 16:00, Thu 16:00","slots":[{"day":"tue","time":"16:00"},{"day":"thu","time":"16:00"}]}'::jsonb);
	n := n + 1; insert into _tutor_test values (n, 'create ' || r.code, r.status);
	if r.status <> 'requested' or r.attributes ->> 'student_first_name' <> 'Tobi' then raise exception 'FAIL: new booking is % / %', r.status, r.attributes; end if;

	begin
		perform public.record_lesson(r.code, v_teacher, 'provider', true, current_date);
		refused := false;
	exception when sqlstate 'P0001' then refused := true;
	end;
	n := n + 1; insert into _tutor_test values (n, 'lesson before accept refused', refused::text);
	if not refused then raise exception 'FAIL: lesson marked on a requested booking'; end if;

	r := public.move_request(r.code, 'scheduled', 'provider', null, null, null, now() + interval '2 days', 'accept');
	n := n + 1; insert into _tutor_test values (n, 'teacher accepts', r.status);
	if r.status <> 'scheduled' then raise exception 'FAIL: accept gave %', r.status; end if;

	begin
		perform public.record_lesson(r.code, v_other, 'provider', true, current_date);
		refused := false;
	exception when sqlstate 'P0002' then refused := true;
	end;
	n := n + 1; insert into _tutor_test values (n, 'other teacher cannot mark', refused::text);
	if not refused then raise exception 'FAIL: another teacher marked the lesson'; end if;

	r := public.record_lesson(r.code, v_teacher, 'agent', true, current_date - 1, now() + interval '3 days', 'Did fractions', 'Page 40');
	-- Events in one transaction share created_at, so find them by kind.
	select * into e from public.request_events where request_id = r.id and kind = 'lesson_held';
	n := n + 1; insert into _tutor_test values (n, 'lesson held via agent', r.status || ' / ' || e.kind || ' / ' || (e.data ->> 'homework'));
	if r.status <> 'active' or e.kind <> 'lesson_held' or e.actor <> 'agent' or e.data ->> 'homework' <> 'Page 40' or e.data ->> 'note' <> 'Did fractions' then
		raise exception 'FAIL: held lesson logged as % / % / %', r.status, e.kind, e.data;
	end if;
	if r.scheduled_at < now() + interval '2 days' then raise exception 'FAIL: next lesson not moved on'; end if;

	begin
		perform public.record_lesson(r.code, v_teacher, 'provider', false, current_date - 1);
		refused := false;
	exception when sqlstate 'P0001' then refused := true;
	end;
	n := n + 1; insert into _tutor_test values (n, 'same lesson twice refused', refused::text);
	if not refused then raise exception 'FAIL: same lesson date marked twice'; end if;

	r := public.record_lesson(r.code, v_teacher, 'provider', false, current_date);
	select * into e from public.request_events where request_id = r.id and kind = 'lesson_missed';
	n := n + 1; insert into _tutor_test values (n, 'lesson missed', r.status || ' / ' || coalesce(e.kind, 'none'));
	if r.status <> 'active' or e.kind is null or e.data ->> 'lesson_date' <> current_date::text then raise exception 'FAIL: missed lesson not logged'; end if;

	-- reschedule joins the same states as lesson_held; the named action is what gets logged.
	r := public.move_request(r.code, 'active', 'provider', null, null, null, now() + interval '4 days', 'reschedule');
	n := n + 1; insert into _tutor_test values (n, 'reschedule logged as reschedule',
		(select string_agg(kind, ',' order by kind) from public.request_events where request_id = r.id and kind in ('reschedule', 'lesson_held')));
	if (select count(*) from public.request_events where request_id = r.id and kind = 'reschedule') <> 1
		or (select count(*) from public.request_events where request_id = r.id and kind = 'lesson_held') <> 1 then
		raise exception 'FAIL: reschedule was not logged as reschedule';
	end if;

	begin
		perform public.move_request(r.code, 'reviewed', 'agent', '5 stars', 'resident', null, null, 'review');
		refused := false;
	exception when sqlstate 'P0001' then refused := true;
	end;
	n := n + 1; insert into _tutor_test values (n, 'review before end refused', refused::text);
	if not refused then raise exception 'FAIL: reviewed active lessons'; end if;

	r := public.move_request(r.code, 'ended', 'agent', null, 'resident', null, null, 'end');
	r := public.move_request(r.code, 'reviewed', 'agent', '★★★★★ (5/5) · Patient teacher', 'resident', null, null, 'review');
	n := n + 1; insert into _tutor_test values (n, 'parent ends and reviews', r.status);
	if r.status <> 'reviewed' then raise exception 'FAIL: review gave %', r.status; end if;

	-- Decline path.
	r := public.create_request('tutor', v_teacher, 'tutor-test-session', 'agent', 'Test: decline');
	r := public.move_request(r.code, 'declined', 'provider', 'Full this term', null, null, null, 'decline');
	n := n + 1; insert into _tutor_test values (n, 'teacher declines', r.status);

	delete from public.requests where resident_session = 'tutor-test-session';
	n := n + 1; insert into _tutor_test values (n, 'cleanup', 'ok');
end;
$$;

select step, check_name, result from _tutor_test order by step;
