# Field test and testing plan

Phase 6 of the [Implementation Plan](specs/06-implementation-plan.md). The
automated tests cover the logic; these checks cover what only shows up on real
phones, real roads and real networks.

## Automated (every push, in CI)

| What | Command | Covers |
|---|---|---|
| Database | `pnpm db:test` | GPS filter (accuracy, 120 km/h jumps, duplicates), batch uploads, phone clock offset, out-and-back routes, stop arrivals, RLS between orgs, anon limits, PIN lockout, alerts, auto-end, retention |
| Shared logic | `pnpm test` | ETA maths (same cases as `eta_seconds()`), formatting rules, send cadence, notification strings |
| Types and lint | `pnpm typecheck && pnpm lint` | web, driver app, shared |
| Edge Functions | `deno check supabase/functions/*/index.ts` | all four functions |

## By hand, on devices

| What | How | Pass if |
|---|---|---|
| RLS isolation | Two admin accounts in two orgs; try to read and edit each other's buses, drivers, trips | Cross-org reads of drivers/trips/GPS are empty; every write is refused |
| Background GPS | Start a trip, lock the phone 15 min; repeat with battery saver on; repeat on a cheap Xiaomi/Redmi | No gap over 60 s (`metrics.sql` query 3); if it fails, the in-app battery steps fix it |
| Offline queue | Airplane mode for 3 min mid-trip, then off | "No signal" banner with a count; all points arrive in order; rider marker doesn't jump backwards |
| Real-time load | Open the rider page in 20 tabs; then hide them | All update; Supabase Realtime connections drop when tabs are hidden |
| Alerts | Save a stop, set a 5 min alert, ride towards it (Android Chrome; iPhone after Add to Home Screen) | One lock-screen alert ~5 min before; never repeated |
| Copy and states | Walk every screen against the Content Guidelines; force each error (wrong PIN ×5, unknown phone, wrong link, location denied) | Every string matches; no raw errors |

## The field test (Gate 2)

1. Set up the real route in the admin editor, drawn along the actual road.
2. Driver app on one phone in the bus, rider page on a second phone.
3. Ride the whole route once. At each stop note the real arrival time.
4. Afterwards run query 1 of [`supabase/queries/metrics.sql`](../supabase/queries/metrics.sql).

**Gate 2 passes when the median ETA error is 3 minutes or less.**

If it doesn't, tune in this order:
- `typical_speed_kmh` on the route (admin editor): too optimistic → ETAs early.
- The 10 km/h speed floor (`ETA_MIN_SPEED_KMH` in `packages/shared/src/constants.ts`
  **and** `eta_seconds()` / `apply_point()` in SQL).
- The 30 m arrival radius (`ARRIVAL_RADIUS_M` and the `+ 30` / `- 30` in `apply_point()`).

Then build the release APK: `pnpm --filter @bus/driver build:release`.
