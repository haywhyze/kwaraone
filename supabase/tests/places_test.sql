-- Places layer in the database. Run in the Supabase SQL editor after the migration and supabase/seed/places.sql.
-- It only reads. The last line raises "PLACES TEST PASSED (...)" on purpose; any other error is a failure.
do $$
declare
	n int := 0;
	v text;
	a public.areas;
begin
	-- Data rules.
	if (select count(*) from public.place_aliases) < 100 then raise exception 'FAIL: places not loaded'; end if;
	select string_agg(name, ', ') into v from public.place_aliases
		where source_url is null or checked_on is null or (lat is null) <> (confidence = 'low');
	if v is not null then raise exception 'FAIL: rows break the source/confidence rules: %', v; end if;
	select string_agg(p.name, ', ') into v from public.place_aliases p
		where p.nearest_area is not null and not exists (select 1 from public.areas ar where ar.name = p.nearest_area);
	if v is not null then raise exception 'FAIL: nearest_area is not an area: %', v; end if;
	-- A place name must not also be an area name or alias, or the place could never be reached.
	select string_agg(p.name || ' / ' || pl, ', ') into v
	from public.place_aliases p, unnest(array_prepend(p.name, p.aliases)) pl
	where exists (select 1 from public.areas ar, unnest(array_prepend(ar.name, ar.aliases)) al
		where replace(public.norm_place(al), ' ', '') = replace(public.norm_place(pl), ' ', ''));
	if v is not null then raise exception 'FAIL: place names that are already area names: %', v; end if;
	n := n + 4;

	-- Every area name and alias still resolves to its own area.
	select string_agg(l || ' -> ' || coalesce(got, '-'), ', ') into v from (
		select l, x.name, (select name from public.match_area(l)) as got
		from public.areas x, unnest(array_prepend(x.name, x.aliases)) l) t
	where got is distinct from name
		and not exists (select 1 from public.areas o, unnest(array_prepend(o.name, o.aliases)) ol
			where o.name <> t.name and replace(public.norm_place(ol), ' ', '') = replace(public.norm_place(t.l), ' ', ''));
	if v is not null then raise exception 'FAIL: area labels that no longer resolve to their area: %', v; end if;
	n := n + 1;

	-- Existing phrases.
	select * into a from public.match_area('near Unity roundabout');
	if a.name is distinct from 'Unity' then raise exception 'FAIL: near Unity roundabout -> %', a.name; end if;
	select * into a from public.match_area('pothole for offa garage road');
	if a.name is distinct from 'Offa Garage' then raise exception 'FAIL: offa garage road -> %', a.name; end if;
	select * into a from public.match_area('Post Office roundabout');
	if a.name is distinct from 'Post Office' then raise exception 'FAIL: Post Office roundabout -> %', a.name; end if;
	n := n + 3;

	-- Landmarks: the nearest mapped area, with the landmark's own point.
	select * into a from public.match_area('Tipper Garage');
	if a.name is distinct from 'Tanke' or a.lat is distinct from 8.48301 or a.lga is distinct from 'Ilorin South' then raise exception 'FAIL: Tipper Garage -> % %', a.name, a.lat; end if;
	select * into a from public.match_area('Pothole dey for Coca Cola junction');
	if a.name is distinct from 'Unity' then raise exception 'FAIL: Coca Cola junction -> %', a.name; end if;
	select * into a from public.match_area('Sobi Hill');
	if a.name is distinct from 'Sobi' or a.lat is distinct from 8.535833 then raise exception 'FAIL: Sobi Hill -> % %', a.name, a.lat; end if;
	-- No mapped area close by: the landmark under its own name and point.
	select * into a from public.match_area('behind Kwara Poly');
	if a.name is distinct from 'Kwara State Polytechnic' or a.lat is null then raise exception 'FAIL: Kwara Poly -> %', a.name; end if;
	-- Low confidence with an area from a published description: the area's point.
	select * into a from public.match_area('Mosalasi Ojude Oba');
	if a.name is distinct from 'Oja Oba' then raise exception 'FAIL: Mosalasi Ojude Oba -> %', a.name; end if;
	-- Known by name only: no row, so file_report asks for the area.
	select * into a from public.match_area('Harmony Estate');
	if a.name is not null then raise exception 'FAIL: Harmony Estate should not be placed, got %', a.name; end if;
	n := n + 6;

	raise exception 'PLACES TEST PASSED (% checks, % places: % high, % medium, % low)', n,
		(select count(*) from public.place_aliases),
		(select count(*) from public.place_aliases where confidence = 'high'),
		(select count(*) from public.place_aliases where confidence = 'medium'),
		(select count(*) from public.place_aliases where confidence = 'low');
end $$;
