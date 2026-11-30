# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-11-30

First complete MVP, covering every P0 and P1 requirement in the PRD (R1–R9).

### Added
- **Database**: Postgres + PostGIS schema with row-level security on every
  table; GPS filter (accuracy, 120 km/h jumps, duplicates), live position,
  stop arrivals and ETA predictions in triggers; one private real-time
  broadcast per route per upload; scheduled jobs for alerts, auto-ending trips
  and 7-day retention.
- **Rider web app** (`/t/[org]`): live map, pick my stop, ETA card, bus
  detail, Live / Delayed / Offline / Off route / Passed states, web push
  alerts 3/5/10 min before arrival, installable PWA.
- **Admin panel** (`/admin`): organisation setup, route + stop editor on a
  map, buses and drivers with one-time PINs, rider link and QR poster, live
  fleet dashboard with force-end and median ETA error.
- **Driver app** (Expo, Android): phone + PIN login, background GPS as a
  foreground service, SQLite offline queue, brand-specific battery-saver
  guide, hold-to-STOP, trip summary, Sentry.
- **Driver browser fallback** (`/drive`).
- **Edge Functions**: `driver-login`, `manage-driver`, `subscribe-alert`,
  `send-alerts`.
- One-step deploy script, CI, runbooks for deployment, field test and pilot.

[0.1.0]: https://github.com/NinadPandith/LiveBusTracker/releases/tag/v0.1.0
