-- Job 9: report tracker. One cached "This week" summary per local government per hour, written
-- by Claude from that week's report rows only. Server only (no policies).
create table public.tracker_summaries (
	lga text not null,
	hour timestamptz not null,
	summary text not null,
	row_count integer not null,
	sample_count integer not null,
	created_at timestamptz not null default now(),
	primary key (lga, hour)
);
alter table public.tracker_summaries enable row level security;
revoke all on public.tracker_summaries from anon, authenticated;

create index reports_lga_created_idx on public.reports (lga, created_at desc);
