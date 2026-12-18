-- Artisans mini app: reviews with 1 to 5 stars and one line, stored on the request.
-- Generic: any mini app with a 'review' transition can use review_request().

alter table public.requests
	add column rating smallint check (rating between 1 and 5),
	add column review text check (char_length(review) <= 300);

create index requests_provider_rating_idx on public.requests (provider_id) where rating is not null;

-- Moves the request to 'reviewed' through move_request (so the workflow and the log still
-- apply) and saves the stars and line in the same transaction.
create or replace function public.review_request(
	p_code text,
	p_actor text,
	p_stars integer,
	p_text text default null
)
returns public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
	r public.requests;
	v_text text := nullif(trim(coalesce(p_text, '')), '');
begin
	if p_stars is null or p_stars < 1 or p_stars > 5 then
		raise exception 'stars must be 1 to 5' using errcode = 'P0001';
	end if;
	r := public.move_request(p_code, 'reviewed', p_actor,
		concat_ws(' · ', repeat('★', p_stars) || ' (' || p_stars || '/5)', v_text), 'resident');
	update public.requests set rating = p_stars, review = left(v_text, 300), updated_at = now()
	where id = r.id returning * into r;
	return r;
end;
$$;

revoke execute on function public.review_request(text, text, integer, text) from public, anon, authenticated;
