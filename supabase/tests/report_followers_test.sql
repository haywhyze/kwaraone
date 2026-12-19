-- Exercise subscriptions and delivery without keeping any fixtures.
do $$
declare
	r public.reports;
	before_follow timestamptz;
	updates jsonb;
	full_feed jsonb;
begin
	begin
		if has_table_privilege('anon', 'public.report_followers', 'select')
			or has_table_privilege('authenticated', 'public.report_followers', 'select')
			or has_function_privilege('anon', 'public.follow_report(text,text)', 'execute')
			or has_function_privilege('authenticated', 'public.followed_reports(text)', 'execute')
			or has_function_privilege('anon', 'public.report_follow_state(text,text)', 'execute')
			or has_function_privilege('authenticated', 'public.follower_evidence(text,text,text)', 'execute')
			or not has_function_privilege('service_role', 'public.follow_report(text,text)', 'execute')
			then raise exception 'Wrong follow permissions'; end if;

		insert into public.reports(code, category, summary, office, is_sample)
		values ('KW-FOLLOW','water','Burst pipe','Demo water office',true) returning * into r;
		insert into public.report_private(report_id, raw_text, reporter_session)
		values (r.id,'private words','original-resident');
		r := public.officer_act(r.code,r.office,'in_progress',null,null,'Checking the pipe',r.updated_at);
		before_follow := r.updated_at;
		begin
			perform public.follow_report(r.code,' ');
			raise exception 'Missing session allowed';
		exception when insufficient_privilege then null; end;
		begin
			perform public.follow_report('KW-MISSING','browser-one');
			raise exception 'Missing code accepted';
		exception when no_data_found then null; end;

		perform public.follow_report(r.code,'browser-one');
		perform public.follow_report(r.code,'browser-one');
		perform public.follow_report(r.code,'original-resident');
		if public.report_follow_state(r.code,'browser-one') <> '{"follower_count":2,"following":true,"can_attach":true}'::jsonb
			or public.report_follow_state(r.code,null) <> '{"follower_count":2,"following":false,"can_attach":false}'::jsonb
			or (select report_count from public.reports where id=r.id) <> 2
			or (select count(*) from public.report_events where report_id=r.id and kind='merged') <> 1
			then raise exception 'Repeat taps or original filer inflated counts'; end if;
		begin
			perform public.follower_evidence(r.code,'stranger','test.jpg');
			raise exception 'Stranger attached evidence';
		exception when insufficient_privilege then null; end;
		begin
			perform public.follower_evidence(r.code,'original-resident','test.jpg');
			raise exception 'Reporter obtained extra evidence slot';
		exception when insufficient_privilege then null; end;
		perform public.follower_evidence(r.code,'browser-one','test.mp4');
		begin
			perform public.follower_evidence(r.code,'browser-one','test.jpg');
			raise exception 'Follower attached twice';
		exception when insufficient_privilege then null; end;
		if not exists(select from public.report_events where report_id=r.id and kind='evidence' and media_url='test.mp4')
			then raise exception 'Evidence missing'; end if;
		r := public.officer_act(r.code,r.office,'in_progress','Inspecting joint',null,'Isolating pipe',before_follow);
		perform public.follow_report(r.code,'browser-two');
		r := public.officer_act(r.code,r.office,'in_progress',null,null,'Replacing pipe',r.updated_at);
		r := public.officer_act(r.code,r.office,'fixed',null,null,null,r.updated_at);
		begin
			perform public.follow_report(r.code,'late');
			raise exception 'Joined a closed report' using errcode='XX000';
		exception when raise_exception then null; end;
		begin
			perform public.resident_evidence(r.code,'browser-one','dispute','Still leaking','test.jpg',r.fixed_at);
			raise exception 'Follow granted dispute rights';
		exception when insufficient_privilege then null; end;
		perform public.resident_evidence(r.code,'original-resident','dispute','Still leaking','test.jpg',r.fixed_at);
		select * into r from public.reports where code='KW-FOLLOW';
		r := public.officer_act(r.code,r.office,'fixed',null,null,null,r.updated_at);
		full_feed := public.followed_reports('browser-one');
		updates := full_feed->0->'updates';
		if jsonb_array_length(updates) is distinct from 5 or updates->4->>'note' is distinct from 'Inspecting joint'
			or updates->1->>'has_media' is distinct from 'true' or updates->0->>'kind' <> 'fixed'
			or updates->1->>'kind' <> 'reopened' or updates->2->>'kind' <> 'fixed'
			or updates->3->>'stage_label' <> 'Replacing pipe' or updates->4->>'stage_label' <> 'Isolating pipe'
			or jsonb_array_length(public.followed_reports('browser-two')->0->'updates') <> 4
			or public.followed_reports('stranger') <> '[]'::jsonb
			or full_feed::text ~ 'browser-one|browser-two|original-resident|private words|session'
			or exists(select from public.report_events where report_id=r.id and text ~ 'browser-one|browser-two|original-resident|private words')
			then raise exception 'Missing, duplicated or private follower data'; end if;
		raise exception using errcode = 'ZX001', message = 'Roll back test data';
	exception when sqlstate 'ZX001' then null; end;
end;
$$;
select 'PASS anonymous follow, merge, evidence, history and permissions' as result;
