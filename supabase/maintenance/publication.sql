-- One-time maintenance after merge and deployment, never a migration.
-- Run the entire file together. Preview rolls back. Review counts before opting in.
begin;
set local lock_timeout = '2s';
lock table public.reports, public.report_events, public.report_followers,
    public.report_private, public.listings in share row exclusive mode;

-- Keep the snapshot in this transaction. Never print resident fields or media URLs.
create temporary view replay_state as
select r.id, to_jsonb(r) as report,
    (select jsonb_agg(e order by e.created_at,e.id) from public.report_events e where e.report_id=r.id) as events,
    (select jsonb_agg(p order by p.id) from public.report_private p where p.report_id=r.id) as filings,
    (select jsonb_agg(f order by f.resident_session) from public.report_followers f where f.report_id=r.id) as followers
from public.reports r where r.code='KW-8913';
create temporary table replay_before on commit drop as select * from replay_state;

do $$
begin
    if not exists (
        select from public.reports r where r.code='KW-8913' and r.is_sample
        and r.area='Tanke' and r.status='fixed' and r.report_count=2
        and (select count(*) from public.report_followers where report_id=r.id) >= 2
        and (select count(media_url) from public.report_events where report_id=r.id)=3
        and (select array_agg(kind order by created_at,id) from public.report_events where report_id=r.id)
            = array['filed','routed','notified','evidence','chased','merged','in_progress',
                    'fixed','replied','reopened','in_progress','fixed','replied']
    ) then raise exception 'Tanke replay changed. Review before proceeding.';
    end if;
end $$;

-- Only reviewed test runs. Require the same timestamp, case and activity level.
create temporary table report_candidates on commit drop as
select r.id from public.reports r join (values
    ('KW-6921','2026-12-18 18:35:55.969764+00','Oloje','road',1),
    ('KW-9052','2026-12-18 21:02:28.347614+00','Okekura','water',2),
    ('KW-2754','2026-12-19 00:59:58.419291+00','Sango','power',2),
    ('KW-6913','2026-12-19 00:59:41.279330+00','Unity','road',19),
    ('KW-2019','2026-12-19 00:59:48.728439+00','Gaa Akanbi','power',16),
    ('KW-1408','2026-12-19 02:07:15.800239+00','Fate','power',3),
    ('KW-5517','2026-12-19 00:59:32.412739+00','Tanke','drainage',17)
) as t(code,at_utc,area,category,filings)
on (r.code,r.created_at,r.area,r.category,r.report_count) =
   (t.code,t.at_utc::timestamptz,t.area,t.category,t.filings)
where r.code <> 'KW-8913' and not r.is_sample and r.status='new'
and not exists (select from public.report_followers where report_id=r.id)
and not exists (select from public.report_events where report_id=r.id
    and (media_url is not null or actor='officer' or created_at >= '2026-12-19 07:30:00+00'));

create temporary table listing_candidates on commit drop as
select id from public.listings
where not is_sample and source like 'Posted by %' and attrs ? 'contact_name'
and (
    (job='harvest' and title='Beans · 5 bags' and area='Share'
     and created_at='2026-12-19 00:58:54.228652+00'
     and attrs - array['crop','quantity','contact_name','quantity_unit']='{}'::jsonb)
    or
    (job='lostfound' and title='ID card' and area='Challenge'
     and created_at='2026-12-19 01:57:29.525479+00'
     and attrs - array['date','item','kind','contact_name']='{}'::jsonb)
);

update public.reports set is_sample=true where id in (select id from report_candidates);
update public.listings set is_sample=true, source='sample',
    attrs=jsonb_set(attrs,'{contact_name}','"Demo resident"')
where id in (select id from listing_candidates);

do $$
begin
    if (select to_jsonb(b) from replay_before b) is distinct from
       (select to_jsonb(a) from replay_state a)
    then raise exception 'Tanke replay changed during cleanup.';
    end if;
end $$;
select (select count(*) from report_candidates) as reports_marked,
       (select count(*) from listing_candidates) as listings_marked,
       (select count(*) from public.reports where not is_sample) as unreviewed_reports,
       (select count(*) from public.listings where not is_sample and source like 'Posted by %') as unreviewed_posts;
drop view replay_state;
rollback;
