-- Sample lesson teachers for the 'tutor' mini app. All rows are is_sample with made-up names
-- (first name and initial only). Points come from supabase/seed/areas.csv.
-- Safe to re-run: adds missing teachers and offerings, and refreshes sample offerings that
-- no booking points at.
--
-- Offering attributes: subject, levels (JSS | SSS | WAEC), availability (weekly windows in Lagos time).

insert into public.providers (miniapp, name, area, lat, lng, contact_label, verified, is_sample)
select 'tutor', t.name, t.area, t.lat, t.lng, 'Message via KwaraOne', t.verified, true
from (values
	('Mrs Kemi A.', 'Adewole', 8.47784, 4.51406, true),
	('Mr Tunde O.', 'Taiwo', 8.48662, 4.55984, true),
	('Miss Aisha Y.', 'Gaa Akanbi', 8.46907, 4.56841, false),
	('Mr Femi D.', 'Tanke', 8.48586, 4.59042, true),
	('Mrs Bisi L.', 'Fate', 8.49429, 4.59402, false),
	('Mr Ibrahim S.', 'Unity', 8.48048, 4.55973, false),
	('Mrs Grace E.', 'Basin', 8.50404, 4.59686, true),
	('Mr Musa K.', 'Sango', 8.50963, 4.58596, false),
	('Miss Halima M.', 'Offa Garage', 8.4533, 4.58118, false),
	('Mr Segun A.', 'Adeta', 8.48548, 4.51268, false)
) as t(name, area, lat, lng, verified)
where not exists (select 1 from public.providers p where p.miniapp = 'tutor' and p.name = t.name);

delete from public.offerings o
using public.providers p
where o.provider_id = p.id and p.miniapp = 'tutor' and p.is_sample and o.is_sample
	and not exists (select 1 from public.requests r where r.offering_id = o.id);

insert into public.offerings (provider_id, miniapp, title, price_min, price_max, unit, attributes, is_sample)
select p.id, 'tutor', o.title, o.price_min, o.price_max, 'per month, 2 lessons a week',
	jsonb_build_object('subject', o.subject, 'levels', o.levels::jsonb, 'availability', o.availability::jsonb, 'mode', 'At home or the teacher''s place'),
	true
from public.providers p
join (values
	('Mrs Kemi A.', 'Maths lessons, SSS and WAEC prep', 'Maths', 20000, 25000, '["SSS","WAEC"]',
		'[{"day":"tue","from":"16:00","to":"19:00"},{"day":"thu","from":"16:00","to":"19:00"},{"day":"sat","from":"10:00","to":"13:00"}]'),
	('Mr Tunde O.', 'Maths lessons, SSS and WAEC prep', 'Maths', 18000, 22000, '["SSS","WAEC"]',
		'[{"day":"mon","from":"17:00","to":"19:00"},{"day":"wed","from":"17:00","to":"19:00"},{"day":"sat","from":"09:00","to":"12:00"}]'),
	('Mr Tunde O.', 'Physics lessons, SSS and WAEC prep', 'Physics', 18000, 22000, '["SSS","WAEC"]',
		'[{"day":"mon","from":"17:00","to":"19:00"},{"day":"wed","from":"17:00","to":"19:00"},{"day":"sat","from":"09:00","to":"12:00"}]'),
	('Miss Aisha Y.', 'English lessons, JSS and SSS', 'English', 15000, 18000, '["JSS","SSS"]',
		'[{"day":"tue","from":"16:00","to":"18:00"},{"day":"thu","from":"16:00","to":"18:00"}]'),
	('Mr Femi D.', 'Physics lessons, SSS and WAEC prep', 'Physics', 22000, 28000, '["SSS","WAEC"]',
		'[{"day":"tue","from":"17:00","to":"20:00"},{"day":"thu","from":"17:00","to":"20:00"},{"day":"sun","from":"15:00","to":"18:00"}]'),
	('Mr Femi D.', 'Chemistry lessons, SSS and WAEC prep', 'Chemistry', 22000, 28000, '["SSS","WAEC"]',
		'[{"day":"tue","from":"17:00","to":"20:00"},{"day":"thu","from":"17:00","to":"20:00"},{"day":"sun","from":"15:00","to":"18:00"}]'),
	('Mrs Bisi L.', 'Yoruba lessons, JSS to WAEC', 'Yoruba', 12000, 15000, '["JSS","SSS","WAEC"]',
		'[{"day":"wed","from":"16:00","to":"18:00"},{"day":"fri","from":"16:00","to":"18:00"}]'),
	('Mr Ibrahim S.', 'Maths lessons, JSS', 'Maths', 12000, 15000, '["JSS"]',
		'[{"day":"mon","from":"16:00","to":"18:00"},{"day":"wed","from":"16:00","to":"18:00"},{"day":"fri","from":"16:00","to":"18:00"}]'),
	('Mrs Grace E.', 'Chemistry lessons, SSS and WAEC prep', 'Chemistry', 20000, 25000, '["SSS","WAEC"]',
		'[{"day":"thu","from":"17:00","to":"19:00"},{"day":"sat","from":"10:00","to":"14:00"}]'),
	('Mr Musa K.', 'English lessons, SSS and WAEC prep', 'English', 15000, 20000, '["SSS","WAEC"]',
		'[{"day":"mon","from":"17:00","to":"19:00"},{"day":"thu","from":"17:00","to":"19:00"}]'),
	('Miss Halima M.', 'Maths lessons, JSS', 'Maths', 10000, 14000, '["JSS"]',
		'[{"day":"tue","from":"15:00","to":"17:00"},{"day":"thu","from":"15:00","to":"17:00"}]'),
	('Miss Halima M.', 'English lessons, JSS', 'English', 10000, 14000, '["JSS"]',
		'[{"day":"tue","from":"15:00","to":"17:00"},{"day":"thu","from":"15:00","to":"17:00"}]'),
	('Mr Segun A.', 'Physics lessons, SSS and WAEC prep', 'Physics', 18000, 24000, '["SSS","WAEC"]',
		'[{"day":"wed","from":"17:00","to":"19:00"},{"day":"sat","from":"14:00","to":"17:00"}]')
) as o(provider, title, subject, price_min, price_max, levels, availability) on o.provider = p.name
where p.miniapp = 'tutor' and p.is_sample
	and not exists (select 1 from public.offerings x where x.provider_id = p.id and x.title = o.title);
