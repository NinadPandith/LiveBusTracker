-- Pilot success metrics (PRD "Success metrics", Implementation Plan "Pilot launch").
-- Run in the Supabase SQL editor. Replace :org with your organisation id, or
-- run `select id, slug from organisations;` first.
--
-- Weekly active riders (target 100+) is not in the database: read unique
-- visitors on /t/{org} in Vercel Analytics.
-- "Where is the bus" calls (target −50%) come from the transport office.

-- 1 · ETA error (target: median ≤ 3 min). Predictions are made once, when the
--     stop is first 10 minutes or less away.
select
  date_trunc('week', t.started_at)::date as week,
  r.name as route,
  count(*) as arrivals,
  round((percentile_cont(0.5) within group (
    order by abs(extract(epoch from sa.arrived_at - sa.predicted_at))) / 60)::numeric, 1) as median_error_min,
  round((percentile_cont(0.9) within group (
    order by abs(extract(epoch from sa.arrived_at - sa.predicted_at))) / 60)::numeric, 1) as p90_error_min,
  round(avg(extract(epoch from sa.arrived_at - sa.predicted_at)) / 60, 1) as mean_bias_min -- + = bus later than predicted
from stop_arrivals sa
join trips t on t.id = sa.trip_id
join routes r on r.id = t.route_id
where t.org_id = :'org'
  and sa.predicted_at is not null and sa.arrived_at is not null
group by 1, 2
order by 1 desc, 2;

-- 2 · Location freshness (target: 95% of updates < 15 s old). Raw GPS is kept
--     7 days, so this covers the last week. Uses the per-trip clock offset to
--     remove phone clock error.
select
  round(100.0 * avg((extract(epoch from l.received_at - l.recorded_at) - coalesce(t.clock_offset_s, 0) < 15)::int), 1)
    as pct_under_15s,
  round((percentile_cont(0.95) within group (
    order by extract(epoch from l.received_at - l.recorded_at) - coalesce(t.clock_offset_s, 0)))::numeric, 1)
    as p95_delay_s,
  count(*) as points
from locations l
join trips t on t.id = l.trip_id
where l.org_id = :'org';

-- 3 · Driver uptime (target: 90% of trips with no gap > 60 s).
with gaps as (
  select l.trip_id,
         max(l.recorded_at - prev) as worst_gap
  from (select trip_id, recorded_at, lag(recorded_at) over (partition by trip_id order by recorded_at) as prev
        from locations where org_id = :'org') l
  group by l.trip_id
)
select
  count(*) as trips,
  round(100.0 * avg((coalesce(g.worst_gap, interval '0') <= interval '60 seconds')::int), 1) as pct_fully_tracked
from trips t
left join gaps g on g.trip_id = t.id
where t.org_id = :'org' and t.status <> 'live'
  and t.started_at > now() - interval '7 days';

-- 4 · Trips per day and how they ended (watch for many auto_ended / force_ended).
select started_at::date as day, status, count(*)
from trips
where org_id = :'org'
group by 1, 2
order by 1 desc, 2;
