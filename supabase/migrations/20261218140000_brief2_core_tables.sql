-- Brief 2: the four shared tables. RLS on everywhere.
-- Anon can read listings, guides and areas. Writes go through the server (service role) only.

create table public.listings (
	id uuid primary key default gen_random_uuid(),
	job text not null,
	title text not null,
	area text,
	lat double precision,
	lng double precision,
	price_min numeric,
	price_max numeric,
	unit text,
	attrs jsonb not null default '{}'::jsonb,
	source text,
	observed_on date,
	is_sample boolean not null default false,
	status text check (status in ('new', 'seen', 'fixed')), -- reports only
	created_at timestamptz not null default now()
);
create index listings_job_idx on public.listings (job);
create index listings_job_area_idx on public.listings (job, area);

create table public.guides (
	id uuid primary key default gen_random_uuid(),
	job text not null,
	topic text not null,
	steps text[] not null default '{}',
	cost text,
	where_to_go text,
	source_url text,
	checked_on date
);
create index guides_job_idx on public.guides (job);

create table public.demand (
	id uuid primary key default gen_random_uuid(),
	job text not null,
	text text not null,
	created_at timestamptz not null default now()
);
create index demand_job_idx on public.demand (job);

-- Filled in brief 3.
create table public.areas (
	name text primary key,
	lga text,
	lat double precision,
	lng double precision
);

alter table public.listings enable row level security;
alter table public.guides enable row level security;
alter table public.demand enable row level security;
alter table public.areas enable row level security;

create policy "listings are readable by everyone" on public.listings for select to anon, authenticated using (true);
create policy "guides are readable by everyone" on public.guides for select to anon, authenticated using (true);
create policy "areas are readable by everyone" on public.areas for select to anon, authenticated using (true);
-- demand: no policies, so only the service role can read or write it.
