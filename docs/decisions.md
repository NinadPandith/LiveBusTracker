# Decisions and changes from the specs

The specs in [`docs/specs/`](specs/) are the source of truth. This page lists
where the implementation differs from them and why, so nobody "fixes" a
deliberate change back.

## Where the specs disagree with each other

| Topic | Disagreement | We follow |
|---|---|---|
| How GPS gets in | PRD and App Flow show an ingest Edge Function and row-change events | Backend Schema + Tech Stack: drivers insert into `locations`; triggers filter, update and broadcast |
| Raw GPS retention | PRD and App Flow say 30 days | Backend Schema: 7 days (`purge_old_data()`) |
| Edge Functions | Tech Stack lists `auto-end-trips` as a function | Backend Schema: it is a SQL job; the four functions are `driver-login`, `manage-driver`, `subscribe-alert`, `send-alerts` |
| ETA speed floor | App Flow says "floor 20 km/h" | PRD + Backend Schema: under 10 km/h use the route's typical speed (default 20 km/h) |
| Repo layout | Tech Stack names the repo `bus-tracker` and has no `i18n/` folder | This repository is the monorepo root; strings live in `packages/shared/i18n/en.json` as the Content Guidelines require |

## Changes to the Backend Schema SQL

**D1 · Private broadcast channels.** The schema sends positions with
`realtime.send(..., private => false)`. On a public channel anyone holding the
anon key can also *send*, so a prankster could broadcast fake bus positions.
Broadcasts now use `private => true`, and a policy on `realtime.messages` lets
`anon` and `authenticated` *receive* on `route:{id}` for routes of orgs they
can view. Nobody can send except the database. Riders still don't sign in. The
web app subscribes with `{ config: { private: true } }`; if real-time fails it
falls back to polling `bus_live` every 10 s.
*Verify on the cloud project:* open the rider page with a live trip and check
the marker moves without polling (network tab shows no repeated `bus_live`
requests).

**D2 · Batch uploads.** Postgres runs `AFTER ... FOR EACH ROW` triggers only
once the whole `INSERT` has finished, so the original per-row trigger checked
every point in a 100-point offline batch against the position from *before*
the batch, and broadcast 100 times. Now:
- `filter_location` (before insert, per row) compares each point with the
  previous stored point of the trip, which includes earlier rows of the same
  batch. It also drops exact duplicates (an upload retried after a timeout).
- `apply_locations` is a statement-level trigger with a transition table: one
  live-position update and one broadcast per trip per batch.
- Stops passed inside a batch get their arrival time from the point closest to
  the stop, not from the newest point.

**D3 · Phone clock offset.** `recorded_at` comes from the phone. A phone whose
clock runs 2 minutes slow would show as Delayed forever; one running fast would
block every later point. `trips.clock_offset_s` keeps the smallest
`received_at − recorded_at` seen on the trip (network delay + clock error), and
`bus_positions.updated_at = recorded_at + offset` is what status, "Updated 10 s
ago" and arrival times use. Ordering still uses the phone clock, which is
consistent within one phone.

**D4 · Out-and-back and loop routes.** `ST_LineLocatePoint` on the whole line
snaps to the nearest piece of road, so on the way back along the same road the
bus jumped to the way out. `route_progress()` now searches only a window from
50 m behind the last progress to the furthest the bus could have driven at
120 km/h, and progress never goes backwards within a trip. The first point of a
trip prefers the first half of the route.

**D5 · Speed.** The phone's speed field is often missing or −1. The 2-minute
average speed is now distance travelled ÷ time over the trip's last 2 minutes of
points (falling back to the phone's speeds when there is less than 20 s of
data).

**D6 · Arrivals and predictions.** The original trigger marked every stop
before the bus as arrived, so a trip starting mid-route "arrived" at stops it
never visited. Arrivals are now only the stops passed between two consecutive
live positions. Predictions (`stop_arrivals.predicted_at`) are written by the
trigger for *every* stop the first time it is 10 minutes or less away, not
only for stops someone subscribed to, so the ETA-error metric covers the whole
route.

**D7 · Extra RPCs the screens need.**
- `driver_board()` and `start_trip()`: the "Bus 3 is already on a trip with
  {Driver}" message needs the other driver's name, which RLS hides from drivers.
- `trip_summary()`: stops passed and tracking gaps for the driver's summary screen.
- `save_route()`: saves a route and its ordered stops in one transaction, so a
  reorder never hits the unique (route, sequence) index halfway.
- `get_network()`: routes and stops as plain `[lat, lng]` JSON so clients never
  parse PostGIS binary.
- `invite_admin()` / `list_admins()`: "Invited admin joins existing org".
- `eta_report()`: median ETA error on the admin dashboard.

**D8 · Tighter permissions.**
- Drivers may only insert `(org_id, bus_id, driver_id, route_id)` into trips and
  only update `status` (column grants); `pin_hash` is readable by nobody.
- Service-only functions (`driver_login_check`, `alerts_due`, `apply_point`, …)
  are revoked from `anon` and `authenticated`.
- Deactivating a bus or a driver ends their live trip (App Flow).
- `auto_end_trips()` also ends trips that never sent a single point after 2
  hours, which would otherwise block the bus forever.

**D9 · PIN check in SQL.** `driver-login` calls `driver_login_check()`, which
compares the PIN with pgcrypto's bcrypt and applies the 5-tries/10-minute lock
in one locked transaction, so two parallel guesses can't both get a try.

## Other choices

- **Service worker:** a small hand-written `public/sw.js` (push + offline shell)
  instead of Serwist, which still has rough edges with the Next.js Turbopack
  build. Same behaviour, no build plugin.
- **Route edits during a live trip** apply right away (the admin editor warns),
  not "on the next trip" as App Flow says; keeping a per-trip copy of the route
  isn't worth the complexity for the pilot.
- **"Next scheduled time"** on the empty map is left out: there is no schedule
  data in the MVP.
- **Database types:** the apps use hand-written result types in
  `packages/shared/src/types.ts` (RPCs return JSON). `pnpm db:types` can generate
  full table types from a local Supabase if you want them.
