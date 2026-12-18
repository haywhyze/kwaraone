-- Sample providers and offerings for the test-only 'demo' mini app. Safe to re-run.
delete from public.providers where miniapp = 'demo' and is_sample;

with p as (
	insert into public.providers (miniapp, name, area, lat, lng, contact_label, verified, is_sample) values
		('demo', 'Demo Fixers (sample)', 'Tanke', 8.4799, 4.6418, 'Call via KwaraOne', true, true),
		('demo', 'Sample Home Services', 'GRA', 8.4966, 4.5503, 'Call via KwaraOne', false, true),
		('demo', 'Test Provider Ilorin', 'Challenge', 8.4626, 4.5721, 'Call via KwaraOne', false, true)
	returning id, name
)
insert into public.offerings (provider_id, miniapp, title, price_min, price_max, unit, attributes, is_sample)
select p.id, 'demo', o.title, o.price_min, o.price_max, o.unit, '{}'::jsonb, true
from p
join (values
	('Demo Fixers (sample)', 'Fix a leaking tap', 3000, 6000, 'per job'),
	('Demo Fixers (sample)', 'Change a socket', 2500, 4000, 'per socket'),
	('Sample Home Services', 'Deep clean a room', 8000, 12000, 'per room'),
	('Test Provider Ilorin', 'Generator service', 7000, 15000, 'per visit')
) as o(provider, title, price_min, price_max, unit) on o.provider = p.name;
