-- Sample reviews for three sample artisans (Yusuf, 19 Dec 2026).
-- Each review goes through the real booking flow: create_request, quoted, accepted, in_progress, done,
-- then review_request, so the review rules hold (1 to 5 stars, only after the job is done).
-- Made-up bookings from the fake session 'sample-seed'; no names, no phone numbers. Review text says (sample).
-- Dates are moved to 10 to 16 Dec 2026 so the demo reset (which removes requests made since its --since time)
-- leaves them alone.
-- Add-only: skips an artisan that already has a 'sample-seed' booking. Changes no existing row.
do $$
declare
	v record;
	v_provider uuid;
	r public.requests;
	v_at timestamptz;
begin
	for v in select * from (values
		('Quickfix Plumbing (sample)', 'Leaking kitchen tap (Adewole)', 'Adewole', 12000, 5, 'Came on time and fixed the tap the same day. (sample review)', '2026-12-10T10:00:00+01:00'),
		('Quickfix Plumbing (sample)', 'Blocked bathroom drain (Adewole)', 'Adewole', 9000, 4, 'Good work, price was fair. Came an hour late. (sample review)', '2026-12-13T15:00:00+01:00'),
		('Brightspark Electricals (sample)', 'Sockets not working in two rooms (Taiwo)', 'Taiwo', 15000, 5, 'Found the fault quickly and explained it well. (sample review)', '2026-12-11T09:30:00+01:00'),
		('Brightspark Electricals (sample)', 'Change fuse box (Taiwo)', 'Taiwo', 25000, 4, 'Neat job. Had to come back once for a missing part. (sample review)', '2026-12-15T11:00:00+01:00'),
		('Coolbreeze AC (sample)', 'AC not cooling (Fate)', 'Fate', 18000, 5, 'Serviced the AC and it cools well now. (sample review)', '2026-12-12T13:00:00+01:00'),
		('Coolbreeze AC (sample)', 'AC gas refill (Fate)', 'Fate', 20000, 3, 'Work was fine but the price went up on the day. (sample review)', '2026-12-16T10:00:00+01:00')
	) as t(provider, job, area, amount, stars, review, at)
	loop
		select id into v_provider from public.providers where miniapp = 'artisan' and name = v.provider;
		continue when v_provider is null;
		continue when exists (
			select 1 from public.requests q
			where q.provider_id = v_provider and q.resident_session = 'sample-seed' and q.attributes->>'sample_job' = v.job
		);
		r := public.create_request('artisan', v_provider, 'sample-seed', 'agent', v.job || ' (sample)', null,
			jsonb_build_object('area', v.area, 'sample_job', v.job));
		r := public.move_request(r.code, 'quoted', 'provider', null, null, v.amount);
		r := public.move_request(r.code, 'accepted', 'agent', null, 'resident');
		r := public.move_request(r.code, 'in_progress', 'provider');
		r := public.move_request(r.code, 'done', 'provider');
		r := public.review_request(r.code, 'agent', v.stars, v.review);
		v_at := v.at::timestamptz;
		update public.requests set created_at = v_at, updated_at = v_at + interval '2 days' where id = r.id;
		-- Space the steps an hour apart in booking order (the events were all written in this one transaction).
		update public.request_events set created_at = v_at + interval '1 hour' * coalesce(
			array_position(array['quoted', 'accepted', 'in_progress', 'done', 'reviewed'], kind), 0)
		where request_id = r.id;
	end loop;
end $$;
