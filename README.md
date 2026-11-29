# Live Bus Tracker

[![CI](https://github.com/NinadPandith/LiveBusTracker/actions/workflows/ci.yml/badge.svg)](https://github.com/NinadPandith/LiveBusTracker/actions/workflows/ci.yml)

Drivers share GPS from a phone; riders see buses move on a map with an ETA to
their stop. Built for a college shuttle pilot (5–20 buses) and multi-tenant from
day one, so the same deployment can serve schools, companies and city operators.

> "I'm in my hostel room. I open the link, pick my stop, and see the bus is 7
> minutes away, so I leave in 3."

| Rider (web, no login) | Driver (Android app) | Transport office (web admin) |
|---|---|---|
| Live map, buses updated every 5–10 s | Phone + PIN, pick bus and route, tap START | Draw routes and stops on a map |
| Pick my stop → "Bus 3 in 6 min" | Tracks with the screen locked | Add buses and drivers (PIN shown once) |
| Live / Delayed / Offline / Off route / Passed | Works offline, uploads when back | Live fleet dashboard, call driver, end trip |
| Push alert ~5 min before the bus arrives | Hold to STOP; trip summary | Rider link + printable QR poster |

## How it works

```mermaid
flowchart LR
  D[Driver app<br/>Expo · background GPS<br/>SQLite offline queue] -- "insert locations<br/>(batches ≤ 100)" --> DB
  P[Driver browser page<br/>/drive fallback] -- insert locations --> DB
  subgraph Supabase
    DB[(Postgres + PostGIS<br/>RLS on every table)]
    T[Triggers: drop bad GPS,<br/>snap to route, arrivals,<br/>ETA predictions]
    RT[Realtime<br/>private channel per route]
    EF[Edge Functions<br/>driver-login · manage-driver<br/>subscribe-alert · send-alerts]
    CRON[pg_cron<br/>alerts · auto-end · retention]
  end
  DB --> T --> RT
  RT -- position --> R[Rider web app<br/>Next.js PWA · Leaflet]
  RT -- position --> A[Admin panel<br/>/admin]
  CRON --> EF -- web push --> R
```

GPS points go straight into Postgres (no function call per point), triggers do
the filtering and broadcast once per upload, and riders subscribe only to their
route's channel. That keeps the pilot inside Supabase, Vercel and Expo free tiers.
The ETA is remaining distance along the route ÷ the bus's 2-minute average speed,
with the route's typical speed under 10 km/h, computed with identical maths in
SQL and TypeScript.

## Repository

```
apps/
  web/          Next.js: rider pages /t/[org], admin /admin, driver fallback /drive
  driver/       Expo driver app (Android): background location task, offline queue
packages/
  shared/       ETA maths, constants, formatting, i18n strings (en.json), types
supabase/
  migrations/   schema, triggers, RLS + RPCs, scheduled jobs
  functions/    four Edge Functions (Deno)
  tests/        SQL tests run by scripts/db-test.sh
  queries/      pilot metrics
docs/
  specs/        PRD, App Flow, Tech Stack, Content Guidelines, Backend Schema, Implementation Plan
  decisions.md  where and why the build differs from the specs
```

## Quick start (local)

Needs Node 22, pnpm 10, Docker (for `supabase start`) and the Supabase CLI.

```bash
pnpm install
supabase start                                   # applies migrations + seed
cp apps/web/.env.example apps/web/.env.local     # URL + anon key from `supabase status`
pnpm --filter @bus/web dev                       # http://localhost:3000
```

Seed data: rider link `http://localhost:3000/t/demo-college`, admin
`admin@demo.test` / `demo-password-123`, drivers `+919900000001` PIN `1234`
and `+919900000002` PIN `5678` (try them at `/drive`). Local Edge Functions:
`supabase functions serve`.

Driver app on a phone: `cp apps/driver/.env.example apps/driver/.env`, then
`pnpm --filter @bus/driver android` (a development build; Expo Go can't run
background location).

Deploying to Supabase, Vercel and EAS: [docs/deployment.md](docs/deployment.md).

## Tests

| | Command | What |
|---|---|---|
| Unit | `pnpm test` | ETA, formatting, send cadence, string sync (35 tests) |
| Database | `pnpm db:test` | 75 assertions on real Postgres + PostGIS: GPS filter, batches, clock offset, out-and-back routes, RLS between orgs, PIN lockout, alerts, auto-end |
| Static | `pnpm typecheck && pnpm lint` | web, driver, shared |
| Functions | `deno check supabase/functions/*/index.ts` | Edge Functions |

All four run in [CI](.github/workflows/ci.yml). Device checks (screen-locked
GPS, battery savers, alerts) and the field test are in
[docs/field-test.md](docs/field-test.md).

## Status against the Implementation Plan

| Phase | Code | Still needs a person |
|---|---|---|
| 0 · Setup | Monorepo, CI, CLAUDE.md | Create Supabase (Mumbai), Vercel, Expo, Sentry accounts |
| 1 · Database | Migrations, seed, RLS, ETA in SQL + TS, tests | `supabase db push` to the cloud project |
| 2 · Admin panel | Sign-in, org setup, routes editor, buses + drivers, settings + QR | Set up real college routes; ask the transport office for the pilot |
| 3 · Driver app | Login, permissions + battery guide, background GPS, offline queue, trip screens | Build the APK; 15-minute screen-locked walk test |
| 4 · Rider app | Live map, pick stop, ETA card, bus detail, all states | Gate 1: watch a real bus move on a friend's phone |
| 5 · Alerts, PWA, dashboard | Web push, manifest, service worker, fleet dashboard, `/drive`, Sentry | VAPID keys + Vault secrets; lock-screen alert test |
| 6 · Field test | Runbook, metrics queries | Ride the route; Gate 2: median ETA error ≤ 3 min |

Pilot checklist and rollout: [docs/pilot-launch.md](docs/pilot-launch.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Rules for AI coding tools are in
[CLAUDE.md](CLAUDE.md).
