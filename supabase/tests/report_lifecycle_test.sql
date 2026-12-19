-- Run after migrations. The inner block rolls back its fixtures and all changes.
do $$
declare
	r public.reports;
	id1 uuid;
	first_fix timestamptz;
	stage text;
	old_version timestamptz;
	media text := 'https://example.test/test.jpg';
	clip text := 'https://example.test/test.webm';
begin
	begin
		if has_function_privilege('anon', 'public.resident_evidence(text,text,text,text,text,timestamptz)', 'execute')
			or has_function_privilege('authenticated', 'public.officer_act(text,text,text,text,text,text,timestamptz)', 'execute')
			or has_function_privilege('anon', 'public.officer_act(text,text,text,text,text,text,timestamptz)', 'execute')
			or not has_function_privilege('service_role', 'public.officer_act(text,text,text,text,text,text,timestamptz)', 'execute')
			or not has_function_privilege('service_role', 'public.file_report(text,text,text,text,text,text,boolean)', 'execute')
			or not has_function_privilege('service_role', 'public.resident_evidence(text,text,text,text,text,timestamptz)', 'execute')
			then raise exception 'Wrong RPC permissions'; end if;
		insert into public.reports(code, category, summary, office, is_sample, created_at)
		values ('KW-TEST', 'road', 'Test pothole', 'Test office', true, now() - interval '5 years')
		returning * into r;
		id1 := r.id;
		insert into public.report_private(report_id, raw_text, reporter_session)
		values (id1, 'pothole', 'filer'), (id1, 'same one', 'merged');
		perform public.resident_evidence('KW-TEST','filer','attach',null,media,null);
		begin
			perform public.resident_evidence('KW-TEST','filer','attach',null,clip,null);
			raise exception 'Duplicate attachment accepted' using errcode = 'XX000';
		exception when raise_exception then null; end;
		begin
			perform public.resident_evidence('KW-TEST','stranger','attach',null,media,null);
			raise exception 'Non-reporter attached evidence';
		exception when insufficient_privilege then null; end;
		begin
			perform public.officer_act('KW-TEST','Other office','in_progress',null,null,'Inspection',r.updated_at);
			raise exception 'Wrong office accepted';
		exception when no_data_found then null; end;
		perform public.chase_reports(1500000);
		old_version := r.updated_at;
		foreach stage in array array[' ', 'Fixed', 'Reopened', repeat('x',73), E'check\nthis'] loop
			begin
				perform public.officer_act('KW-TEST','Test office','in_progress',null,null,stage,r.updated_at);
				raise exception 'Invalid label accepted' using errcode = 'XX000';
			exception when raise_exception or check_violation then null; end;
		end loop;
		foreach stage in array array['Inspecting the pothole','Waiting for asphalt','Resurfacing the lane'] loop
			r := public.officer_act('KW-TEST','Test office','in_progress','Test note',media,stage,r.updated_at);
			if r.status <> 'in_progress' or r.seen_at is null or not exists(select from public.report_events where report_id = id1
				and kind = 'in_progress' and stage_label = stage and actor = 'officer' and text = 'Test note' and media_url = media)
				then raise exception 'Missing stage or evidence %', stage; end if;
		end loop;
		begin
			perform public.officer_act('KW-TEST','Test office','fixed',null,null,null,old_version);
			raise exception 'Stale fix accepted' using errcode = 'XX000';
		exception when raise_exception then null; end;
		r := public.officer_act('KW-TEST','Test office','fixed','Test note',media,null,r.updated_at);
		begin
			perform public.officer_act('KW-TEST','Test office','in_progress',null,null,'New work',r.updated_at);
			raise exception 'Closed report edited' using errcode = 'XX000';
		exception when raise_exception then null; end;
		first_fix := r.fixed_at;
		if first_fix is null or r.fix_note is distinct from 'Test note' then raise exception 'No fix'; end if;
		begin
			perform public.resident_evidence('KW-TEST','stranger','dispute','Still broken',clip,first_fix);
			raise exception 'Wrong reporter accepted';
		exception when insufficient_privilege then null; end;
		begin
			perform public.resident_evidence('KW-TEST','filer','dispute',' ',clip,first_fix);
			raise exception 'Blank note accepted' using errcode = 'XX000';
		exception when raise_exception then null; end;
		begin
			perform public.resident_evidence('KW-TEST','filer','dispute','Still broken',null,first_fix);
			raise exception 'Missing evidence accepted' using errcode = 'XX000';
		exception when raise_exception then null; end;
		begin
			perform public.resident_evidence('KW-TEST','filer','dispute','Still broken',clip,first_fix - interval '1 second');
			raise exception 'Stale dispute accepted' using errcode = 'XX000';
		exception when raise_exception then null; end;
		perform public.resident_evidence('KW-TEST','merged','dispute','Still broken',clip,first_fix);
		select * into r from public.reports where id = id1;
		if r.status <> 'reopened' or r.reopened_at is null or r.fixed_at is not null or r.seen_at is not null
			or r.fix_note is not null or r.fix_photo_url is not null then raise exception 'Fix not cleared'; end if;
		if not exists(select from public.report_events where report_id = id1 and actor = 'resident'
			and kind = 'reopened' and text = 'Still broken' and media_url = clip)
			then raise exception 'No resident dispute event'; end if;
		begin
			perform public.resident_evidence('KW-TEST','merged','dispute','Still broken',clip,first_fix);
			raise exception 'Repeated dispute accepted' using errcode = 'XX000';
		exception when raise_exception then null; end;
		if exists(select from public.chase_reports(1500000) c where c = 'KW-TEST') then raise exception 'Premature reminder'; end if;
		update public.reports set reopened_at = now() - interval '4 years' where id = id1;
		perform public.chase_reports(1500000);
		perform public.chase_reports(1500000);
		if (select count(*) from public.report_events where report_id = id1 and kind = 'chased') <> 2 then
			raise exception 'Expected one reminder per cycle'; end if;
		-- A disputed fix may be corrected directly without replaying any steps.
		r := public.officer_act('KW-TEST','Test office','fixed',null,null,null,r.updated_at);
		if r.status <> 'fixed' or (select count(*) from public.report_events where report_id = id1 and kind = 'fixed') <> 2
			or not exists(select from public.report_events where report_id = id1 and kind = 'fixed' and media_url = media)
			then raise exception 'Fix history lost'; end if;
		update public.reports set status = 'seen' where id = id1;
		r := public.officer_act('KW-TEST','Test office','in_progress',null,clip,'Checking the road',r.updated_at);
		if r.status <> 'in_progress' then raise exception 'Old seen status unsupported'; end if;
		raise exception using errcode = 'ZX001', message = 'Roll back test data';
	exception when sqlstate 'ZX001' then null; end;
end;
$$;
select 'PASS report lifecycle, permissions, evidence, disputes, reminders and re-fix' as result;
