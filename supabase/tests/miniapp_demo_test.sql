-- Mini-app kit test: run against the database (Supabase SQL editor, psql or MCP execute_sql).
-- Creates 'demo' requests, walks them through every allowed state, checks disallowed moves
-- are refused, then deletes what it made. Raises an exception on the first failure;
-- returns one row per check on success.
create temp table if not exists _miniapp_test (step int, check_name text, result text);
truncate _miniapp_test;

do $$
declare
	v_provider uuid;
	r public.requests;
	n int := 0;
	refused boolean;
	v_events int;

begin
	select id into v_provider from public.providers where miniapp = 'demo' and is_sample order by name limit 1;
	if v_provider is null then raise exception 'FAIL: no demo provider seeded'; end if;

	-- Path A: requested -> quoted -> accepted -> accepted (reschedule) -> done -> reviewed
	r := public.create_request('demo', v_provider, 'test-session', 'agent', 'Test: leaking tap in kitchen');
	n := n + 1; insert into _miniapp_test values (n, 'create ' || r.code, r.status);
	if r.status <> 'requested' then raise exception 'FAIL: new request is %', r.status; end if;

	r := public.move_request(r.code, 'quoted', 'provider', 'Can come tomorrow', null, 5000);
	n := n + 1; insert into _miniapp_test values (n, 'provider quotes 5000', r.status || ' / ' || r.quote_amount);
	r := public.move_request(r.code, 'accepted', 'agent', null, 'resident');
	n := n + 1; insert into _miniapp_test values (n, 'agent accepts quote for resident', r.status);
	r := public.move_request(r.code, 'accepted', 'provider', 'Moved to the afternoon', null, null, now() + interval '1 day');
	n := n + 1; insert into _miniapp_test values (n, 'provider reschedules', r.status || ' / scheduled');
	r := public.move_request(r.code, 'accepted', 'agent', null, 'resident', null, now() + interval '2 days');
	n := n + 1; insert into _miniapp_test values (n, 'agent reschedules for resident', r.status);
	r := public.move_request(r.code, 'done', 'provider');
	n := n + 1; insert into _miniapp_test values (n, 'provider marks done', r.status);
	r := public.move_request(r.code, 'reviewed', 'resident', '5 stars, neat work');
	n := n + 1; insert into _miniapp_test values (n, 'resident reviews', r.status);

	select count(*) into v_events from public.request_events e where e.request_id = r.id;
	n := n + 1; insert into _miniapp_test values (n, 'events logged for ' || r.code, v_events::text);
	if v_events <> 7 then raise exception 'FAIL: expected 7 events, got %', v_events; end if;
	if not exists (select 1 from public.request_events e where e.request_id = r.id and e.actor = 'agent' and e.kind = 'accept_quote') then
		raise exception 'FAIL: agent action not logged with actor agent';
	end if;

	-- Disallowed moves must be refused and leave the request unchanged.
	begin
		perform public.move_request(r.code, 'requested', 'provider');
		refused := false;
	exception when sqlstate 'P0001' then refused := true;
	end;
	n := n + 1; insert into _miniapp_test values (n, 'reviewed -> requested refused', refused::text);
	if not refused then raise exception 'FAIL: disallowed move was allowed'; end if;

	-- Path B: requested -> accepted (provider) -> cancelled (resident)
	r := public.create_request('demo', v_provider, 'test-session', 'resident', 'Test: socket sparking');
	begin
		perform public.move_request(r.code, 'done', 'provider');  -- skipping accepted
		refused := false;
	exception when sqlstate 'P0001' then refused := true;
	end;
	n := n + 1; insert into _miniapp_test values (n, 'requested -> done refused', refused::text);
	if not refused then raise exception 'FAIL: skip to done was allowed'; end if;
	begin
		perform public.move_request(r.code, 'accepted', 'resident');  -- wrong role
		refused := false;
	exception when sqlstate 'P0001' then refused := true;
	end;
	n := n + 1; insert into _miniapp_test values (n, 'resident cannot accept own request', refused::text);
	if not refused then raise exception 'FAIL: wrong role was allowed'; end if;
	begin
		perform public.move_request(r.code, 'accepted', 'resident', null, 'provider');  -- impersonation
		refused := false;
	exception when sqlstate 'P0001' then refused := true;
	end;
	n := n + 1; insert into _miniapp_test values (n, 'resident cannot act as provider', refused::text);
	if not refused then raise exception 'FAIL: impersonation was allowed'; end if;
	r := public.move_request(r.code, 'accepted', 'provider');
	r := public.move_request(r.code, 'cancelled', 'resident', 'Fixed it myself');
	n := n + 1; insert into _miniapp_test values (n, 'accept then resident cancels', r.status);

	-- Path C: requested -> declined (provider); quoted -> declined (resident)
	r := public.create_request('demo', v_provider, 'test-session', 'resident', 'Test: decline');
	r := public.move_request(r.code, 'declined', 'provider', 'Fully booked');
	n := n + 1; insert into _miniapp_test values (n, 'provider declines', r.status);
	r := public.create_request('demo', v_provider, 'test-session', 'resident', 'Test: quote declined');
	r := public.move_request(r.code, 'quoted', 'provider', null, null, 90000);
	r := public.move_request(r.code, 'declined', 'agent', 'Too expensive', 'resident');
	n := n + 1; insert into _miniapp_test values (n, 'resident declines quote via agent', r.status);
	r := public.create_request('demo', v_provider, 'test-session', 'resident', 'Test: cancel while quoted');
	r := public.move_request(r.code, 'quoted', 'provider', null, null, 4000);
	r := public.move_request(r.code, 'cancelled', 'resident');
	n := n + 1; insert into _miniapp_test values (n, 'resident cancels quoted', r.status);
	r := public.create_request('demo', v_provider, 'test-session', 'resident', 'Test: cancel while requested');
	r := public.move_request(r.code, 'cancelled', 'resident');
	n := n + 1; insert into _miniapp_test values (n, 'resident cancels requested', r.status);

	-- Clean up.
	delete from public.requests where resident_session = 'test-session';
	n := n + 1; insert into _miniapp_test values (n, 'cleanup', 'ok');
end;
$$;

select step, check_name, result from _miniapp_test order by step;
