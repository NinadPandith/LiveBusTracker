<div align="center">

# 🚌 Live Bus Tracker

**Drivers share GPS from a phone. Riders see the bus move on a map and know when it reaches their stop.**

Built for a college shuttle pilot, and multi-tenant from day one, so the same deployment serves
colleges, schools, companies and city operators.

[![Live demo](https://img.shields.io/badge/demo-live-16a34a?logo=vercel&logoColor=white)](https://livebustracker-web.vercel.app/t/demo-college)
[![CI](https://github.com/NinadPandith/LiveBusTracker/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/NinadPandith/LiveBusTracker/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20PostGIS-3ecf8e?logo=supabase&logoColor=white)
![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo)

[**Live demo**](https://livebustracker-web.vercel.app/t/demo-college) ·
[Docs](docs/) ·
[Deploy your own](docs/deployment.md) ·
[Report a bug](https://github.com/NinadPandith/LiveBusTracker/issues/new?template=bug_report.md)

</div>

> *"I'm in my hostel room. I open the link, pick my stop, and see the bus is 7 minutes away, so I leave in 3."*

<p align="center">
  <img src="docs/images/rider-map.jpg" alt="Rider live map with two buses and the ETA card" width="250" />
  &nbsp;
  <img src="docs/images/rider-bus.jpg" alt="Bus detail with minutes to the rider's stop" width="250" />
  &nbsp;
  <img src="docs/images/driver-live.jpg" alt="Driver screen while a trip is live" width="250" />
</p>
<p align="center">
  <img src="docs/images/admin-fleet.jpg" alt="Admin live fleet dashboard" width="770" />
</p>

## Try it

The demo runs on the same code as this repository, with a fictional college in Bengaluru.

| Who | Open | Sign in |
|---|---|---|
| 🧑‍🎓 **Rider** | [livebustracker-web.vercel.app/t/demo-college](https://livebustracker-web.vercel.app/t/demo-college) | Nobody signs in |
| 🚌 **Driver** (on a phone) | [livebustracker-web.vercel.app/drive](https://livebustracker-web.vercel.app/drive) | `9900000001`, PIN `1234` |
| 🏢 **Transport office** | [livebustracker-web.vercel.app/admin](https://livebustracker-web.vercel.app/admin) | `admin@demo.test` / `demo-password-123` |

Start a trip on your phone as the driver, walk around, and watch the bus move on the rider page.
The demo routes are in Bengaluru, so you'll show as *Off route* elsewhere. Draw a short route near you in
**Admin → Routes** to see real ETAs. Demo accounts are shared, so other visitors may change the data.

## Features

| Riders · web, no login | Drivers · Android app | Transport office · web admin |
|---|---|---|
| Live map, positions every 5–10 s | Phone + PIN, pick bus and route, **START** | Draw routes and drop stops on a map |
| **Pick my stop** → "Bus 3 in 6 min" | Keeps tracking with the screen locked | Add buses and drivers, PIN shown once |
| Live · Delayed · Offline · Off route · Passed | Works offline, uploads when back | Live fleet dashboard, call driver, end trip |
| Push alert 3 / 5 / 10 min before arrival | Battery-saver guide for Xiaomi, Oppo, Vivo… | Rider link + printable QR poster |
| Installable PWA, accessible, dark mode | Hold-to-STOP, trip summary | Median ETA error report |

A browser page (`/drive`) works for drivers who can't install the app.

## How it works

```mermaid
flowchart LR
  D[Driver app<br/>Expo · background GPS<br/>SQLite offline queue] -- "insert points<br/>(batches ≤ 100)" --> DB
  P[Driver browser page<br/>/drive] -- insert points --> DB
  subgraph Supabase
    DB[(Postgres + PostGIS<br/>row-level security)]
    T[Triggers: drop bad GPS,<br/>snap to route, stop arrivals,<br/>ETA predictions]
    RT[Realtime<br/>private channel per route]
    EF[Edge Functions<br/>driver-login · manage-driver<br/>subscribe-alert · send-alerts]
    CRON[pg_cron<br/>alerts · auto-end · retention]
  end
  DB --> T --> RT
  RT -- position --> R[Rider web app<br/>Next.js PWA · Leaflet]
  RT -- position --> A[Admin panel]
  CRON --> EF -- web push --> R
```

- **No server per GPS point.** Drivers write straight into Postgres; triggers filter bad fixes, snap the bus
  to its route and broadcast **once per upload** on that route's private channel. This keeps a 20-bus
  pilot inside the free tiers of Supabase, Vercel and Expo.
- **ETA** = distance left along the route ÷ the bus's 2-minute average speed, falling back to the route's
  typical speed when the bus is nearly stopped. The same maths runs in SQL and TypeScript, pinned by tests on
  both sides.
- **Robust to real phones and roads:** offline batches are checked point by point, phones with wrong clocks
  are corrected, out-and-back routes don't confuse the way back with the way out, and trips end themselves
  after 20 minutes parked at the last stop.

Why the build differs from the original specs in places: [docs/decisions.md](docs/decisions.md).

## Tech stack

| Layer | Choice |
|---|---|
| Language | TypeScript (strict) everywhere |
| Web (riders + admin) | Next.js 16 App Router, Tailwind CSS 4, Leaflet + OpenStreetMap |
| Driver app | Expo SDK 58 (React Native), expo-location + expo-task-manager, expo-sqlite |
| Backend | Supabase: Postgres 17 + PostGIS, Realtime, Auth, Edge Functions (Deno), pg_cron |
| Alerts | Web Push (VAPID) from an Edge Function |
| Hosting | Vercel (web), Expo EAS (APK) |
| Quality | Vitest, SQL tests on real Postgres, GitHub Actions, Sentry |

## Repository layout

```
apps/
  web/          Next.js: rider pages /t/[org], admin /admin, driver fallback /drive
  driver/       Expo driver app: background location task, offline queue
packages/
  shared/       ETA maths, constants, formatting, i18n strings (en.json), types
supabase/
  migrations/   schema, triggers, row-level security + RPCs, scheduled jobs
  functions/    Edge Functions (Deno)
  tests/        SQL tests (pnpm db:test)
  queries/      pilot success metrics
scripts/        db-test.sh, deploy-supabase.py
docs/           specs, decisions, deployment, field test, pilot launch
```

## Getting started

**Prerequisites:** Node 22, pnpm 10, Docker, Supabase CLI.

```bash
pnpm install
supabase start                                   # local Supabase: migrations + demo data
cp apps/web/.env.example apps/web/.env.local     # paste API URL + anon key from `supabase status`
supabase functions serve                         # in a second terminal
pnpm --filter @bus/web dev                       # http://localhost:3000
```

The same demo logins as above work locally. For the driver app on a phone:
`cp apps/driver/.env.example apps/driver/.env`, then `pnpm --filter @bus/driver android`
(a development build; Expo Go can't run background location).

## Deploy your own

1. Create a Supabase project, then run
   `SUPABASE_ACCESS_TOKEN=… python3 scripts/deploy-supabase.py --project-ref <ref> --seed`.
   It applies the migrations, stores secrets, deploys the functions and prints your Vercel variables.
2. Import this repo in Vercel with root directory `apps/web` and those variables.
3. Build the driver APK with `eas build --platform android --profile preview`.

Full guide: [docs/deployment.md](docs/deployment.md).

## Testing

| | Command | Covers |
|---|---|---|
| Unit | `pnpm test` | ETA maths, formatting, send cadence, notification strings |
| Database | `pnpm db:test` | 75 assertions on Postgres + PostGIS: GPS filter, batches, clock offset, routes, RLS between orgs, PIN lockout, alerts, auto-end |
| Static | `pnpm typecheck && pnpm lint` | web, driver app, shared package |
| Functions | `deno check supabase/functions/*/index.ts` | Edge Functions |

All of these run in [CI](.github/workflows/ci.yml) on every push. The full flow (driver login → GPS → live
rider map → admin dashboard → STOP) was also exercised end to end on a local Supabase stack. On-device checks
and the field test are in [docs/field-test.md](docs/field-test.md).

## Roadmap

- [x] **MVP**: live map, ETA, driver app, statuses, admin panel, public rider link (PRD R1–R6)
- [x] **P1**: near-stop alerts, admin live view, driver browser fallback (R7–R9)
- [ ] Field test on a real bus: median ETA error ≤ 3 min
- [ ] Pilot with one college (January 2027)
- [ ] Private organisations with email-domain login (R10)
- [ ] Trip history and on-time reports (R11)
- [ ] Hardware GPS trackers via webhook (R12)
- [ ] Hindi and regional languages (R13)

## Documentation

| | |
|---|---|
| [Product specs](docs/specs/) | PRD, app flow, tech stack, content guidelines, backend schema, implementation plan |
| [Decisions](docs/decisions.md) | Where and why the build differs from the specs |
| [Deployment](docs/deployment.md) | Supabase, Vercel and EAS setup |
| [Field test](docs/field-test.md) | Device checks and the ETA accuracy gate |
| [Pilot launch](docs/pilot-launch.md) | Rollout plan and success metrics |

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues
privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Ninad Pandith M N

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
