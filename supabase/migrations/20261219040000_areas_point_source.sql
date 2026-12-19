-- Where each area's map point comes from: 'osm' (the feature in osm_ref) or 'override' (our own point,
-- with the reason in point_note). Null when the area has no point (wards, places kept for matching only).

alter table public.areas
	add column point_source text check (point_source in ('osm', 'override')),
	add column point_note text,
	add constraint areas_point_source_needs_point check (point_source is null or (lat is not null and lng is not null)),
	add constraint areas_override_needs_note check (point_source is distinct from 'override' or point_note is not null);

update public.areas set point_source = 'osm'
where lat is not null and lng is not null and osm_ref ~ '^(node|way|relation)/[0-9]+$';

-- GRA: the centre of nine OSM nodes whose names say GRA (see supabase/seed/osm/README.md), not one OSM feature.
update public.areas
set point_source = 'override', point_note = 'centre of 9 OSM nodes naming GRA', osm_ref = null
where name = 'GRA' and osm_ref = 'centre of 9 OSM nodes naming GRA';
