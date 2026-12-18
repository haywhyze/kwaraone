-- Job 5: guides get the words people use for them (English and Pidgin), and a note for what the
-- official page didn't say or didn't load.
alter table public.guides
	add column keywords text[] not null default '{}',
	add column note text;
