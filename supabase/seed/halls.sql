-- Event hall booking (mini app 'hall'), 2026-12-19: 8 sample halls with invented names, sizes and
-- price ranges. No phone numbers and no real venues; points come from public.areas. One offering
-- each (hall hire per day) with attributes.capacity and attributes.features.
-- Add-only: skips halls and offerings already there. Apply together with supabase/miniapps.sql.
insert into public.providers (miniapp, name, area, lat, lng, contact_label, verified, is_sample)
select 'hall', h.name, h.area, a.lat, a.lng, 'Message through KwaraOne', false, true
from (values
	('Harmony Event Hall (sample)', 'GRA'),
	('Emirate View Hall (sample)', 'Oja Oba'),
	('Tanke Garden Hall (sample)', 'Tanke'),
	('Fate Royal Marquee (sample)', 'Fate'),
	('Unity Civic Hall (sample)', 'Unity'),
	('Sango Community Hall (sample)', 'Sango'),
	('Basin Pavilion (sample)', 'Basin'),
	('Adewole Meeting Room (sample)', 'Adewole')
) as h(name, area)
left join public.areas a on a.name = h.area
where not exists (select 1 from public.providers p where p.miniapp = 'hall' and p.name = h.name);

insert into public.offerings (provider_id, miniapp, title, price_min, price_max, unit, attributes, is_sample)
select p.id, 'hall', 'Hall hire', o.pmin, o.pmax, 'per day (sample price)',
	jsonb_build_object('capacity', o.capacity, 'features', o.features), true
from public.providers p
join (values
	('Harmony Event Hall (sample)', 500, 350000, 600000, 'chairs and tables, generator, parking'),
	('Emirate View Hall (sample)', 800, 500000, 900000, 'chairs and tables, generator, stage, parking'),
	('Tanke Garden Hall (sample)', 250, 150000, 280000, 'chairs and tables, outdoor garden'),
	('Fate Royal Marquee (sample)', 1000, 700000, 1200000, 'marquee, chairs and tables, generator, parking'),
	('Unity Civic Hall (sample)', 350, 200000, 380000, 'chairs and tables, generator'),
	('Sango Community Hall (sample)', 150, 60000, 120000, 'chairs only'),
	('Basin Pavilion (sample)', 300, 180000, 320000, 'chairs and tables, open sides'),
	('Adewole Meeting Room (sample)', 60, 30000, 60000, 'chairs, projector screen')
) as o(provider, capacity, pmin, pmax, features) on o.provider = p.name
where p.miniapp = 'hall' and p.is_sample
	and not exists (select 1 from public.offerings x where x.provider_id = p.id and x.title = 'Hall hire');
