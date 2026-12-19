-- Places layer: local place names (junctions, bus stops, schools, mosques, churches, estates) that
-- people use to say where they are. Each row is a public place name with where the name and the
-- point came from. A row with no point is kept for its name only and is always 'low'.
--   high   = a public source names it and a published point for that same place backs it up
--   medium = one published point, or the point belongs to a named feature at that place
--   low    = no point; nearest_area only if a source says which area it is in

create table public.place_aliases (
	name text primary key,
	aliases text[] not null default '{}',
	kind text not null,
	lat double precision,
	lng double precision,
	nearest_area text,
	confidence text not null check (confidence in ('high', 'medium', 'low')),
	source_url text not null,
	coord_source text,
	checked_on date not null,
	note text,
	check ((lat is null) = (lng is null)),
	check (lat is not null or confidence = 'low')
);

alter table public.place_aliases enable row level security;
create policy "place aliases are readable by everyone" on public.place_aliases for select to anon, authenticated using (true);

-- match_area now also reads place names. A place resolves to its nearest mapped area (keeping the
-- place's own point when it has one, so the pin sits at the landmark); a place with a point but no
-- mapped area nearby comes back under its own name. A place with neither is skipped, so the caller
-- still asks for the area. On equal scores an area wins over a place.
create or replace function public.match_area(p_text text)
returns setof public.areas
language sql
stable
set search_path = ''
as $$
	with input as (select public.norm_place(p_text) as t),
	labels as (
		select a.name, a.lga, a.lat, a.lng, a.kind, a.aliases, a.osm_ref, public.norm_place(l) as term, 0 as is_place
		from public.areas a
		cross join lateral unnest(array_prepend(a.name, a.aliases)) as l
		union all
		select coalesce(a.name, p.name), a.lga, coalesce(p.lat, a.lat), coalesce(p.lng, a.lng),
			coalesce(a.kind, 'area'), coalesce(a.aliases, p.aliases), a.osm_ref, public.norm_place(l), 1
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
	)
	select name, lga, lat, lng, kind, aliases, osm_ref
	from scored
	where score > 0
	order by score desc,
		is_place,
		case kind when 'area' then 0 when 'market' then 1 else 2 end,
		(lat is null),
		name
	limit 1;
$$;
revoke execute on function public.match_area(text) from public, anon, authenticated;
