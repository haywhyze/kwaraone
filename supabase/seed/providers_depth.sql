-- Depth pass (2026-12-19): 30 more sample artisans (3 in each of 10 more Ilorin areas) and 10 more
-- sample teachers. All is_sample, invented names, no phone numbers; points come from public.areas.
-- Add-only and safe to re-run: skips providers that already exist by name and offerings by title.
with artisans(name, trade, area) as (values
	('Pipewise Plumbing (sample)', 'plumber', 'GRA'),
	('Brightwire Electricals (sample)', 'electrician', 'GRA'),
	('Engineright Motors (sample)', 'mechanic', 'GRA'),
	('Kaftan Corner Tailors (sample)', 'tailor', 'Maraba'),
	('Hardwood Works (sample)', 'carpenter', 'Maraba'),
	('Coldspot AC (sample)', 'ac_repair', 'Maraba'),
	('Tyrecare Vulcanising (sample)', 'vulcaniser', 'Oja Oba'),
	('Sureflow Plumbers (sample)', 'plumber', 'Oja Oba'),
	('Sparkfix Electric (sample)', 'electrician', 'Oja Oba'),
	('Quickstart Garage (sample)', 'mechanic', 'Ipata'),
	('Smartcut Fashion (sample)', 'tailor', 'Ipata'),
	('Doorfix Carpentry (sample)', 'carpenter', 'Ipata'),
	('Breezefix Cooling (sample)', 'ac_repair', 'Okelele'),
	('Roadgrip Tyres (sample)', 'vulcaniser', 'Okelele'),
	('Tankfix Plumbing (sample)', 'plumber', 'Okelele'),
	('Lightway Electricals (sample)', 'electrician', 'Sobi'),
	('Torque Auto Works (sample)', 'mechanic', 'Sobi'),
	('Aso Oke Stitches (sample)', 'tailor', 'Sobi'),
	('Plankmaster Joinery (sample)', 'carpenter', 'Adeta'),
	('Polar Aircon Services (sample)', 'ac_repair', 'Adeta'),
	('Pumpup Vulcaniser (sample)', 'vulcaniser', 'Adeta'),
	('Steadyflow Pipes (sample)', 'plumber', 'Post Office'),
	('Safehouse Wiring (sample)', 'electrician', 'Post Office'),
	('Roadmate Mechanics (sample)', 'mechanic', 'Post Office'),
	('Perfect Hem Tailoring (sample)', 'tailor', 'Okekura'),
	('Woodline Furniture (sample)', 'carpenter', 'Okekura'),
	('Icecool AC Works (sample)', 'ac_repair', 'Okekura'),
	('Fasttyre Repairs (sample)', 'vulcaniser', 'Ago'),
	('Cleanline Plumbing (sample)', 'plumber', 'Ago'),
	('Goodcurrent Electric (sample)', 'electrician', 'Ago')
),
services(trade, title, pmin, pmax, unit) as (values
	('plumber', 'Leaking tap or pipe repair', 5000, 15000, 'per job'), ('plumber', 'Pipe line or tank connection', 10000, 40000, 'per job'),
	('electrician', 'Socket, switch or bulb fault', 3000, 10000, 'per job'), ('electrician', 'House wiring fault finding', 10000, 50000, 'per job'),
	('mechanic', 'Car fault check', 5000, 15000, 'per visit'), ('mechanic', 'Brake pads fitting (labour)', 8000, 25000, 'per job'),
	('tailor', 'Native wear sewing', 8000, 25000, 'per outfit'), ('tailor', 'Alterations', 1500, 5000, 'per item'),
	('carpenter', 'Door, lock or hinge repair', 5000, 20000, 'per job'), ('carpenter', 'Furniture repair', 10000, 40000, 'per job'),
	('ac_repair', 'AC servicing', 8000, 15000, 'per unit'), ('ac_repair', 'AC gas refill', 15000, 35000, 'per unit'),
	('vulcaniser', 'Tyre puncture repair', 1000, 3000, 'per tyre'), ('vulcaniser', 'Wheel balancing', 3000, 8000, 'per wheel')
),
inserted as (
	insert into public.providers (miniapp, name, area, lat, lng, contact_label, verified, is_sample)
	select 'artisan', x.name, x.area, a.lat, a.lng, 'Message through KwaraOne', false, true
	from artisans x left join public.areas a on a.name = x.area
	where not exists (select 1 from public.providers p where p.miniapp = 'artisan' and p.name = x.name)
	returning id, name
)
insert into public.offerings (provider_id, miniapp, title, price_min, price_max, unit, attributes, is_sample)
select i.id, 'artisan', s.title, s.pmin, s.pmax, s.unit, jsonb_build_object('trade', s.trade), true
from inserted i join artisans x on x.name = i.name join services s on s.trade = x.trade;

insert into public.providers (miniapp, name, area, lat, lng, contact_label, verified, is_sample)
select 'tutor', t.name, t.area, a.lat, a.lng, 'Message via KwaraOne', t.verified, true
from (values
	('Mrs Funke B.', 'GRA', true),
	('Mr Yakub A.', 'Maraba', false),
	('Miss Rukayat O.', 'Okelele', false),
	('Mr Daniel E.', 'Sobi', true),
	('Mrs Kafayat S.', 'Ipata', false),
	('Mr Abdulrahman J.', 'Oja Oba', false),
	('Mrs Ngozi C.', 'Challenge', true),
	('Mr Wasiu L.', 'Post Office', false),
	('Miss Esther A.', 'Basin', false),
	('Mr Lateef B.', 'Tanke', true)
) as t(name, area, verified)
left join public.areas a on a.name = t.area
where not exists (select 1 from public.providers p where p.miniapp = 'tutor' and p.name = t.name);

insert into public.offerings (provider_id, miniapp, title, price_min, price_max, unit, attributes, is_sample)
select p.id, 'tutor', o.title, o.price_min, o.price_max, 'per month, 2 lessons a week',
	jsonb_build_object('subject', o.subject, 'levels', o.levels::jsonb, 'availability', o.availability::jsonb, 'mode', 'At home or the teacher''s place'),
	true
from public.providers p
join (values
	('Mrs Funke B.', 'Maths lessons, SSS and WAEC prep', 'Maths', 22000, 28000, '["SSS","WAEC"]',
		'[{"day":"mon","from":"17:00","to":"19:00"},{"day":"thu","from":"17:00","to":"19:00"},{"day":"sat","from":"10:00","to":"13:00"}]'),
	('Mr Yakub A.', 'Chemistry lessons, SSS and WAEC prep', 'Chemistry', 18000, 23000, '["SSS","WAEC"]',
		'[{"day":"tue","from":"16:30","to":"18:30"},{"day":"sat","from":"09:00","to":"12:00"}]'),
	('Miss Rukayat O.', 'English lessons, JSS and SSS', 'English', 12000, 16000, '["JSS","SSS"]',
		'[{"day":"mon","from":"16:00","to":"18:00"},{"day":"wed","from":"16:00","to":"18:00"}]'),
	('Mr Daniel E.', 'Physics lessons, SSS and WAEC prep', 'Physics', 20000, 25000, '["SSS","WAEC"]',
		'[{"day":"wed","from":"17:00","to":"19:00"},{"day":"sun","from":"14:00","to":"17:00"}]'),
	('Mr Daniel E.', 'Maths lessons, SSS and WAEC prep', 'Maths', 20000, 25000, '["SSS","WAEC"]',
		'[{"day":"wed","from":"17:00","to":"19:00"},{"day":"sun","from":"14:00","to":"17:00"}]'),
	('Mrs Kafayat S.', 'Yoruba lessons, JSS to WAEC', 'Yoruba', 10000, 14000, '["JSS","SSS","WAEC"]',
		'[{"day":"tue","from":"16:00","to":"18:00"},{"day":"thu","from":"16:00","to":"18:00"}]'),
	('Mr Abdulrahman J.', 'Maths lessons, JSS', 'Maths', 10000, 13000, '["JSS"]',
		'[{"day":"mon","from":"16:00","to":"18:00"},{"day":"fri","from":"16:00","to":"18:00"}]'),
	('Mrs Ngozi C.', 'English lessons, SSS and WAEC prep', 'English', 18000, 22000, '["SSS","WAEC"]',
		'[{"day":"tue","from":"17:00","to":"19:00"},{"day":"sat","from":"11:00","to":"14:00"}]'),
	('Mr Wasiu L.', 'Chemistry lessons, SSS and WAEC prep', 'Chemistry', 20000, 26000, '["SSS","WAEC"]',
		'[{"day":"thu","from":"17:00","to":"19:00"},{"day":"sun","from":"15:00","to":"18:00"}]'),
	('Mr Wasiu L.', 'Physics lessons, SSS and WAEC prep', 'Physics', 20000, 26000, '["SSS","WAEC"]',
		'[{"day":"thu","from":"17:00","to":"19:00"},{"day":"sun","from":"15:00","to":"18:00"}]'),
	('Miss Esther A.', 'Maths lessons, JSS', 'Maths', 12000, 15000, '["JSS"]',
		'[{"day":"tue","from":"15:30","to":"17:30"},{"day":"thu","from":"15:30","to":"17:30"}]'),
	('Mr Lateef B.', 'English lessons, SSS and WAEC prep', 'English', 16000, 20000, '["SSS","WAEC"]',
		'[{"day":"mon","from":"17:00","to":"19:00"},{"day":"sat","from":"10:00","to":"12:00"}]')
) as o(provider, title, subject, price_min, price_max, levels, availability) on o.provider = p.name
where p.miniapp = 'tutor' and p.is_sample
	and not exists (select 1 from public.offerings x where x.provider_id = p.id and x.title = o.title);
