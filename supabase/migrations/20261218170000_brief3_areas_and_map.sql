-- Brief 3: area lookup and live map.

alter table public.areas
	add column kind text not null default 'area' check (kind in ('area', 'market', 'ward')),
	add column aliases text[] not null default '{}',
	add column osm_ref text;

-- New pins appear on /map without a refresh. Anon already has select on listings, so RLS lets the changes through.
alter publication supabase_realtime add table public.listings;
