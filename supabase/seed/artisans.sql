-- Artisans mini app: 30 sample artisans across 10 Ilorin areas, with offerings and rough price ranges.
-- All sample: invented names marked (sample), no phone numbers. Prices are rough guides, not checked quotes.
-- Safe to re-run: skips artisans that already exist by name.
with artisans(name, trade, area) as (values
	('Quickfix Plumbing (sample)', 'plumber', 'Adewole'), ('Clearflow Pipes (sample)', 'plumber', 'Tanke'),
	('Dripstop Plumbers (sample)', 'plumber', 'Fate'), ('Tapright Plumbing (sample)', 'plumber', 'Gaa Akanbi'),
	('Waterline Works (sample)', 'plumber', 'Challenge'), ('Brightspark Electricals (sample)', 'electrician', 'Taiwo'),
	('Safewire Electric (sample)', 'electrician', 'Basin'), ('Powerline Fixers (sample)', 'electrician', 'Sango'),
	('Lightup Electricals (sample)', 'electrician', 'Offa Garage'), ('Switchgood Electric (sample)', 'electrician', 'Unity'),
	('Roadready Motors (sample)', 'mechanic', 'Adewole'), ('Gearbox Garage (sample)', 'mechanic', 'Tanke'),
	('Steady Engine Works (sample)', 'mechanic', 'Fate'), ('Smoothride Autos (sample)', 'mechanic', 'Gaa Akanbi'),
	('Finestitch Tailors (sample)', 'tailor', 'Challenge'), ('Needlepoint Fashion (sample)', 'tailor', 'Taiwo'),
	('Agbada Masters (sample)', 'tailor', 'Basin'), ('Neatfit Tailoring (sample)', 'tailor', 'Sango'),
	('Strongwood Carpentry (sample)', 'carpenter', 'Offa Garage'), ('Hinge and Frame Works (sample)', 'carpenter', 'Unity'),
	('Timbercraft Joinery (sample)', 'carpenter', 'Adewole'), ('Solid Door Carpenters (sample)', 'carpenter', 'Tanke'),
	('Coolbreeze AC (sample)', 'ac_repair', 'Fate'), ('Chillfix Aircon (sample)', 'ac_repair', 'Gaa Akanbi'),
	('Freshair Cooling (sample)', 'ac_repair', 'Challenge'), ('Frostline AC Services (sample)', 'ac_repair', 'Taiwo'),
	('Roundtyre Vulcanising (sample)', 'vulcaniser', 'Basin'), ('Quickpatch Tyres (sample)', 'vulcaniser', 'Sango'),
	('Airfill Vulcaniser (sample)', 'vulcaniser', 'Offa Garage'), ('Steadywheel Tyres (sample)', 'vulcaniser', 'Unity')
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
