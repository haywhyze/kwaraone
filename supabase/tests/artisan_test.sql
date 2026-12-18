-- Artisans mini app, end to end in the database. Run in the Supabase SQL editor.
-- It leaves nothing behind: the last line raises "ARTISAN TEST PASSED (...)" on purpose, which rolls
-- the whole block back. Any other error is a failure.
do $$
declare
	v_provider uuid;
	r public.requests;
	n int := 0;
	refused boolean;
	v_events int;
	log text := '';
begin
	select id into v_provider from public.providers where miniapp = 'artisan' and is_sample order by name limit 1;
	if v_provider is null then raise exception 'FAIL: no sample artisans (apply supabase/seed/artisans.sql)'; end if;
	n := n + 1; log := log || n || ' artisans=' || (select count(*) from public.providers where miniapp = 'artisan' and is_sample) || '; ';

	r := public.create_request('artisan', v_provider, 'artisan-test', 'agent', 'Test: leaking tap (Adewole)', null, '{"area":"Adewole"}'::jsonb);
	n := n + 1; log := log || n || ' request=' || r.status || '; ';
	r := public.move_request(r.code, 'quoted', 'provider', null, null, 15000);
	n := n + 1; log := log || n || ' quote=' || r.status || '/' || r.quote_amount || '; ';
	r := public.move_request(r.code, 'quoted', 'provider', 'New price', null, 14000);
	n := n + 1; log := log || n || ' change-quote=' || r.quote_amount || '; ';
	r := public.move_request(r.code, 'accepted', 'agent', null, 'resident');
	n := n + 1; log := log || n || ' accept=' || r.status || '/agreed ' || r.quote_amount || '; ';
	r := public.move_request(r.code, 'in_progress', 'provider');
	n := n + 1; log := log || n || ' start=' || r.status || '; ';
	r := public.move_request(r.code, 'done', 'provider');
	n := n + 1; log := log || n || ' done=' || r.status || '; ';

	begin perform public.review_request(r.code, 'agent', 6, 'Too many'); refused := false;
	exception when sqlstate 'P0001' then refused := true; end;
	n := n + 1; log := log || n || ' six-stars refused=' || refused || '; ';
	if not refused then raise exception 'FAIL: 6 stars allowed'; end if;

	r := public.review_request(r.code, 'agent', 5, 'E do well');
	n := n + 1; log := log || n || ' review=' || r.status || '/' || r.rating || '/' || r.review || '; ';
	if r.rating <> 5 or r.status <> 'reviewed' then raise exception 'FAIL: review not saved'; end if;
	select count(*) into v_events from public.request_events e where e.request_id = r.id;
	n := n + 1; log := log || n || ' events=' || v_events || '; ';
	if v_events <> 7 then raise exception 'FAIL: expected 7 events, got %', v_events; end if;

	r := public.create_request('artisan', v_provider, 'artisan-test', 'resident', 'Test: skip');
	begin perform public.move_request(r.code, 'accepted', 'provider'); refused := false;
	exception when sqlstate 'P0001' then refused := true; end;
	n := n + 1; log := log || n || ' accept-without-quote refused=' || refused || '; ';
	if not refused then raise exception 'FAIL: artisan accepted without a quote'; end if;
	begin perform public.review_request(r.code, 'resident', 4, null); refused := false;
	exception when sqlstate 'P0001' then refused := true; end;
	n := n + 1; log := log || n || ' review-before-done refused=' || refused || '; ';
	if not refused then raise exception 'FAIL: reviewed before done'; end if;
	r := public.move_request(r.code, 'declined', 'provider', 'Fully booked');
	n := n + 1; log := log || n || ' decline=' || r.status;

	raise exception 'ARTISAN TEST PASSED (% checks, rolled back): %', n, log;
end;
$$;
