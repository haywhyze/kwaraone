-- Generated from supabase/seed/offices.csv. Directory leads from Yusuf's data notes, not verified routing.
insert into public.offices (category, lga, name, desk, source, source_url) values
	('road', 'Ilorin West', 'Kwara State Road Maintenance Agency (KWARMA)', null, 'ilorin.info, Nov 2018 (directory lead; Ministry of Works also repairs roads, which one takes public reports is unconfirmed)', null),
	('road', 'Ilorin East', 'Kwara State Road Maintenance Agency (KWARMA)', null, 'ilorin.info, Nov 2018 (directory lead; Ministry of Works also repairs roads, which one takes public reports is unconfirmed)', null),
	('road', 'Ilorin South', 'Kwara State Road Maintenance Agency (KWARMA)', null, 'ilorin.info, Nov 2018 (directory lead; Ministry of Works also repairs roads, which one takes public reports is unconfirmed)', null),
	('drainage', 'Ilorin West', 'Kwara State Environmental Protection Agency (KWEPA)', null, 'Kwara Ministry of Communications site, Apr 2025 (directory lead)', null),
	('drainage', 'Ilorin East', 'Kwara State Environmental Protection Agency (KWEPA)', null, 'Kwara Ministry of Communications site, Apr 2025 (directory lead)', null),
	('drainage', 'Ilorin South', 'Kwara State Environmental Protection Agency (KWEPA)', null, 'Kwara Ministry of Communications site, Apr 2025 (directory lead)', null),
	('waste', 'Ilorin West', 'Kwara State Environmental Protection Agency (KWEPA)', null, 'Kwara Ministry of Communications site, Apr 2025 (directory lead)', null),
	('waste', 'Ilorin East', 'Kwara State Environmental Protection Agency (KWEPA)', null, 'Kwara Ministry of Communications site, Apr 2025 (directory lead)', null),
	('waste', 'Ilorin South', 'Kwara State Environmental Protection Agency (KWEPA)', null, 'Kwara Ministry of Communications site, Apr 2025 (directory lead)', null),
	('water', 'Ilorin West', 'Kwara State Water Corporation', null, 'ilorin.info, Jan 2025 (directory lead; 1 Sulu Gambari Road, Ilorin)', null),
	('water', 'Ilorin East', 'Kwara State Water Corporation', null, 'ilorin.info, Jan 2025 (directory lead; 1 Sulu Gambari Road, Ilorin)', null),
	('water', 'Ilorin South', 'Kwara State Water Corporation', null, 'ilorin.info, Jan 2025 (directory lead; 1 Sulu Gambari Road, Ilorin)', null),
	('power', 'Ilorin West', 'Ibadan Electricity Distribution Company (IBEDC)', null, 'TheCable, Jun 2023 (directory lead; local Ilorin office unconfirmed)', null),
	('power', 'Ilorin East', 'Ibadan Electricity Distribution Company (IBEDC)', null, 'TheCable, Jun 2023 (directory lead; local Ilorin office unconfirmed)', null),
	('power', 'Ilorin South', 'Ibadan Electricity Distribution Company (IBEDC)', null, 'TheCable, Jun 2023 (directory lead; local Ilorin office unconfirmed)', null),
	('security', 'Ilorin West', 'Kwara State Police Command', null, 'ilorin.info, Mar 2026 (directory lead; no verified local number, emergencies go to 112)', null),
	('security', 'Ilorin East', 'Kwara State Police Command', null, 'ilorin.info, Mar 2026 (directory lead; no verified local number, emergencies go to 112)', null),
	('security', 'Ilorin South', 'Kwara State Police Command', null, 'ilorin.info, Mar 2026 (directory lead; no verified local number, emergencies go to 112)', null),
	('other', 'Ilorin West', 'Kwara State Government (general)', null, 'No specific office in the data notes yet', null),
	('other', 'Ilorin East', 'Kwara State Government (general)', null, 'No specific office in the data notes yet', null),
	('other', 'Ilorin South', 'Kwara State Government (general)', null, 'No specific office in the data notes yet', null)
on conflict (category, lga) do update set name = excluded.name, desk = excluded.desk, source = excluded.source, source_url = excluded.source_url;
