-- Neighbourhood board: residents' posts in an area, with likes and comments on any board card.
-- Add-only: three new tables, nothing existing is changed. All access goes through the server
-- (service role); RLS is on with no policies, so the browser cannot read or write these directly.
-- No phone numbers or contact details: the server rejects them before a row is written.

create table public.board_posts (
	id uuid primary key default gen_random_uuid(),
	area text not null,                         -- an areas.name
	kind text not null default 'share' check (kind in ('ask', 'share')),
	author text not null default 'Resident',    -- "Resident", or a made-up name on sample rows
	body text not null check (char_length(body) between 3 and 500),
	status text not null default 'visible' check (status in ('visible', 'flagged', 'removed')),
	is_sample boolean not null default false,
	session text,                               -- the poster's anonymous session id; never shown
	flagged_at timestamptz,
	reviewed_at timestamptz,
	reviewed_by text,                           -- the officer's office name
	created_at timestamptz not null default now()
);
create index board_posts_area_idx on public.board_posts (area, created_at desc);
create index board_posts_status_idx on public.board_posts (status);

-- item_key names any card on the board: 'post:<uuid>', 'report:<code>', 'listing:<uuid>' or 'hall:<uuid>'.
create table public.board_likes (
	item_key text not null,
	session text not null,
	created_at timestamptz not null default now(),
	primary key (item_key, session)
);

create table public.board_comments (
	id uuid primary key default gen_random_uuid(),
	item_key text not null,
	author text not null default 'Resident',
	body text not null check (char_length(body) between 1 and 300),
	status text not null default 'visible' check (status in ('visible', 'removed')),
	is_sample boolean not null default false,
	session text,
	created_at timestamptz not null default now()
);
create index board_comments_item_idx on public.board_comments (item_key, created_at);

alter table public.board_posts enable row level security;
alter table public.board_likes enable row level security;
alter table public.board_comments enable row level security;
