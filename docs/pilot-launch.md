# Pilot launch

From the [Implementation Plan](specs/06-implementation-plan.md): four weeks
from 4 January 2027, one bus first, then every bus.

## Buffer week (28 Dec – 3 Jan)

- [ ] Transport office approval (Gate 3) and one named contact person
- [ ] Real routes, stops, buses and drivers set up in the admin panel
- [ ] APK installed on each driver's phone; walk each driver through START,
      STOP and the battery settings in person (~10 min each)
- [ ] QR poster printed for each stop (Admin → Settings → Download QR poster)
- [ ] WhatsApp message with the rider link ready
- [ ] Baseline: how many "where is the bus" calls a day the office gets

## Rollout

| Week | Scope | Watch for |
|---|---|---|
| 4 Jan | 1 bus, 1 friendly driver; link shared with ~20 friends | Tracking gaps, driver confusion |
| 11 Jan | All buses; link in class and hostel groups; posters up | Real-time connections near 200; complaints |
| 18 Jan | Normal use; fix the top issues each week | ETA error by route |
| 25 Jan | Measure and write up results | All five metrics |

## Metrics

| Metric | Target | Where |
|---|---|---|
| Weekly active riders | 100+ | Vercel Analytics, unique visitors on `/t/{org}` |
| ETA error | Median ≤ 3 min | `metrics.sql` query 1, or the admin dashboard card |
| Location freshness | 95% of updates < 15 s old | `metrics.sql` query 2 |
| Driver uptime | 90% of trips with no gap > 60 s | `metrics.sql` query 3 |
| "Where is the bus" calls | Down 50% | Transport office, before vs after |

## If you fall behind

Cut from the top of the plan's list (driver browser fallback, delay push, QR
generator, dashboard map, route drawing tool, push alerts). Never cut
background GPS, the offline queue, RLS, ETA, statuses or the field test.
