-- match_area() returns setof areas, and its select named the columns one by one.
-- 20261219040000 added areas.point_source and areas.point_note, so the function
-- failed with 42P13 (too few columns) and file_report stopped working.
-- It now builds a whole areas row, so a new column on areas cannot break it again.
-- For a landmark that brings its own point, point_source and point_note are null:
-- they describe the area's point, not the landmark's.

create or replace function public.match_area(p_text text)
returns setof public.areas
language sql
stable
set search_path = ''
as $$
	with input as (select public.norm_place(p_text) as t),
	labels as (
		select to_jsonb(a) as j, a.name, a.kind, a.lat, public.norm_place(l) as term, 0 as is_place
		from public.areas a
		cross join lateral unnest(array_prepend(a.name, a.aliases)) as l
		union all
		select coalesce(to_jsonb(a), '{}'::jsonb)
				|| jsonb_build_object(
					'name', coalesce(a.name, p.name),
					'lat', coalesce(p.lat, a.lat),
					'lng', coalesce(p.lng, a.lng),
					'kind', coalesce(a.kind, 'area'),
					'aliases', coalesce(a.aliases, p.aliases))
				|| case when p.lat is not null
					then jsonb_build_object('point_source', null, 'point_note', null)
					else '{}'::jsonb end,
			coalesce(a.name, p.name), coalesce(a.kind, 'area'), coalesce(p.lat, a.lat),
			public.norm_place(l), 1
		from public.place_aliases p
		left join public.areas a on a.name = p.nearest_area
		cross join lateral unnest(array_prepend(p.name, p.aliases)) as l
		where a.name is not null or p.lat is not null
	),
	scored as (
		select labels.*,
			case
				when replace(labels.term, ' ', '') = replace(input.t, ' ', '') then 1000 + length(labels.term)
				when (' ' || input.t || ' ') like ('% ' || labels.term || ' %') then length(labels.term)
				else 0
			end as score
		from labels, input
		where input.t <> '' and labels.term <> ''
	),
	best as (
		select j
		from scored
		where score > 0
		order by score desc,
			is_place,
			case kind when 'area' then 0 when 'market' then 1 else 2 end,
			(lat is null),
			name
		limit 1
	)
	select r.*
	from best, lateral jsonb_populate_record(null::public.areas, best.j) as r;
$$;
revoke execute on function public.match_area(text) from public, anon, authenticated;
