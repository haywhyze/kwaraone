-- Job 4: harvest listings. The listing itself (crop, quantity, area, price, contact name, map pin)
-- is public in listings. A phone number, stored only when the farmer typed one, and the poster's
-- session stay here: no policies, so only the server (service role) reads them, and the harvest
-- search returns the phone only to someone searching for that crop.
create table public.listing_private (
	listing_id uuid primary key references public.listings (id) on delete cascade,
	phone text check (phone ~ '^\+?[0-9 ]{7,20}$'),
	poster_session text,
	created_at timestamptz not null default now()
);
alter table public.listing_private enable row level security;
revoke all on public.listing_private from anon, authenticated;

create index listings_harvest_crop_idx on public.listings ((attrs ->> 'crop'), created_at desc) where job = 'harvest';
