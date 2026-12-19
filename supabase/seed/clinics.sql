-- Clinic appointments (mini app 'clinic'), 2026-12-19: 10 sample clinics, invented names, no phone
-- numbers, points from public.areas. One offering each (general consultation, sample fee) with
-- weekly appointment slots in attributes.slots. Add-only: skips clinics and offerings already there.
insert into public.providers (miniapp, name, area, lat, lng, contact_label, verified, is_sample)
select 'clinic', c.name, c.area, a.lat, a.lng, 'Message through KwaraOne', false, true
from (values
	('Tanke Family Clinic (sample)', 'Tanke'),
	('Oke-Odo Health Centre (sample)', 'Tanke'),
	('GRA Medical Practice (sample)', 'GRA'),
	('Fate Road Clinic (sample)', 'Fate'),
	('Sango Community Clinic (sample)', 'Sango'),
	('Adewole Care Clinic (sample)', 'Adewole'),
	('Taiwo Road Clinic (sample)', 'Taiwo'),
	('Oja Oba Health Post (sample)', 'Oja Oba'),
	('Gaa Akanbi Family Clinic (sample)', 'Gaa Akanbi'),
	('Basin Wellness Clinic (sample)', 'Basin')
) as c(name, area)
left join public.areas a on a.name = c.area
where not exists (select 1 from public.providers p where p.miniapp = 'clinic' and p.name = c.name);

insert into public.offerings (provider_id, miniapp, title, price_min, price_max, unit, attributes, is_sample)
select p.id, 'clinic', 'General consultation', o.pmin, o.pmax, 'per visit (sample fee)',
	jsonb_build_object('slots', o.slots::jsonb), true
from public.providers p
join (values
	('Tanke Family Clinic (sample)', 3000, 5000, '[{"day":"mon","times":["08:00","08:30","09:00","09:30","10:00","10:30","11:00","14:00","14:30","15:00"]},{"day":"tue","times":["08:00","08:30","09:00","09:30","10:00","10:30","11:00","14:00","14:30","15:00"]},{"day":"wed","times":["08:00","08:30","09:00","09:30","10:00","10:30","11:00"]},{"day":"thu","times":["08:00","08:30","09:00","09:30","10:00","10:30","11:00","14:00","14:30","15:00"]},{"day":"fri","times":["08:00","08:30","09:00","09:30","10:00","10:30","11:00","14:00","14:30"]},{"day":"sat","times":["09:00","09:30","10:00","10:30","11:00"]},{"day":"sun","times":["10:00","10:30","11:00","11:30"]}]'),
	('Oke-Odo Health Centre (sample)', 2000, 3500, '[{"day":"mon","times":["09:00","09:30","10:00","10:30","11:00","11:30"]},{"day":"tue","times":["09:00","09:30","10:00","10:30","11:00","11:30"]},{"day":"wed","times":["09:00","09:30","10:00","10:30","11:00","11:30"]},{"day":"thu","times":["09:00","09:30","10:00","10:30","11:00","11:30"]},{"day":"fri","times":["09:00","09:30","10:00","10:30","11:00","11:30","14:00","14:30","15:00","15:30"]},{"day":"sat","times":["10:00","10:30","11:00"]},{"day":"sun","times":["13:00","13:30","14:00"]}]'),
	('GRA Medical Practice (sample)', 5000, 10000, '[{"day":"mon","times":["10:00","10:30","11:00","15:00","15:30","16:00"]},{"day":"tue","times":["10:00","10:30","11:00","15:00","15:30","16:00"]},{"day":"wed","times":["10:00","10:30","11:00","15:00","15:30","16:00"]},{"day":"thu","times":["10:00","10:30","11:00","15:00","15:30","16:00"]},{"day":"fri","times":["10:00","10:30","11:00","15:00","15:30"]}]'),
	('Fate Road Clinic (sample)', 3000, 6000, '[{"day":"mon","times":["08:30","09:00","09:30","10:00","13:00","13:30"]},{"day":"wed","times":["08:30","09:00","09:30","10:00","13:00","13:30"]},{"day":"fri","times":["08:30","09:00","09:30","10:00","13:00","13:30"]},{"day":"sat","times":["09:00","09:30","10:00"]}]'),
	('Sango Community Clinic (sample)', 2000, 4000, '[{"day":"mon","times":["08:00","09:00","10:00","11:00","14:00","15:00"]},{"day":"tue","times":["08:00","09:00","10:00","11:00","14:00","15:00"]},{"day":"wed","times":["08:00","09:00","10:00","11:00","14:00","15:00"]},{"day":"thu","times":["08:00","09:00","10:00","11:00","14:00","15:00"]},{"day":"fri","times":["08:00","09:00","10:00","11:00"]},{"day":"sat","times":["09:00","10:00","11:00"]}]'),
	('Adewole Care Clinic (sample)', 2500, 5000, '[{"day":"tue","times":["09:00","09:30","10:00","10:30","16:00","16:30"]},{"day":"thu","times":["09:00","09:30","10:00","10:30","16:00","16:30"]},{"day":"sat","times":["09:00","09:30","10:00","10:30","11:00"]}]'),
	('Taiwo Road Clinic (sample)', 3000, 5000, '[{"day":"mon","times":["08:00","08:30","09:00","09:30","10:00"]},{"day":"tue","times":["08:00","08:30","09:00","09:30","10:00"]},{"day":"wed","times":["08:00","08:30","09:00","09:30","10:00"]},{"day":"thu","times":["08:00","08:30","09:00","09:30","10:00"]},{"day":"fri","times":["08:00","08:30","09:00","09:30","10:00","14:00","14:30"]}]'),
	('Oja Oba Health Post (sample)', 1500, 3000, '[{"day":"mon","times":["09:00","10:00","11:00","12:00"]},{"day":"wed","times":["09:00","10:00","11:00","12:00"]},{"day":"thu","times":["09:00","10:00","11:00","12:00"]},{"day":"sat","times":["09:00","10:00","11:00"]}]'),
	('Gaa Akanbi Family Clinic (sample)', 2500, 4500, '[{"day":"mon","times":["08:30","09:30","10:30","14:30","15:30"]},{"day":"tue","times":["08:30","09:30","10:30","14:30","15:30"]},{"day":"thu","times":["08:30","09:30","10:30","14:30","15:30"]},{"day":"fri","times":["08:30","09:30","10:30"]},{"day":"sat","times":["10:00","11:00"]}]'),
	('Basin Wellness Clinic (sample)', 3000, 6000, '[{"day":"tue","times":["09:00","09:30","10:00","10:30","11:00"]},{"day":"wed","times":["09:00","09:30","10:00","10:30","11:00","15:00","15:30"]},{"day":"fri","times":["09:00","09:30","10:00","10:30","11:00","15:00","15:30"]},{"day":"sun","times":["14:00","14:30","15:00"]}]')
) as o(provider, pmin, pmax, slots) on o.provider = p.name
where p.miniapp = 'clinic' and p.is_sample
	and not exists (select 1 from public.offerings x where x.provider_id = p.id and x.title = 'General consultation');
