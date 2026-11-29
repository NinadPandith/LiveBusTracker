# Implementation Plan: Live Bus Tracker

Nov 29, 2026 · @Ninad Pandith M N

Building solo at 2–3 hours a day, the MVP takes about 60 hours: build finishes by Dec 27, 2026, and the pilot starts when college reopens in January. This plan sequences the work in Doc, using Doc, Doc, Doc and Doc.

## Plan at a glance

The driver app is the longest phase at a week, and the first real milestone is a bus moving live on a map by 20 December.

![build and pilot timeline · 7 phases, 3 gates](images/plan-timeline.png)

build and pilot timeline · 7 phases, 3 gates

Diamonds are gates: don't start the next phase until the gate passes. The buffer week absorbs slips and the holidays.

## Assumptions and changes from the PRD

The plan keeps the PRD's MVP scope but stretches the 2-week build to 4 weeks, because the PRD assumed more hours per day than you have.

| Topic       | PRD said                        | This plan                                 | Why                                                                                                          |
|-------------|---------------------------------|-------------------------------------------|--------------------------------------------------------------------------------------------------------------|
| Build time  | 2 weeks                         | 4 weeks (29 Nov – 27 Dec), ~60 hours      | Solo at 2–3 h/day ≈ 15–17 h/week                                                                             |
| Pilot start | Week 3                          | Week of 4 Jan 2027                        | Late December is usually college holidays; buses and riders return in January (confirm your college's dates) |
| GPS path    | Through an ingest Edge Function | Straight into Postgres with triggers      | Stays on the free tier (Tech Stack, Backend Schema)                                                          |
| Scope       | P0 + P1 if time allows          | All P0 and P1 (R1–R9); P2 after the pilot | P1 alerts and PWA fallback matter for real users                                                             |
| Team        | Not stated                      | You, plus AI coding tools                 | —                                                                                                            |

**Weekly rhythm:** about 2.5 hours on weekdays and a longer 4–5 hour block on one weekend day for the hard parts (background GPS, field test). Each phase ends with a short "done when" check; don't start the next phase until it passes.

## Phases

Seven build phases, each ending with a check you can run in five minutes. Build the backend first so every screen has real data, and get a bus moving on a map by 20 December.

### Phase 0 · Setup · 29–30 Nov · ~4 h

Uses: Tech Stack (Setup, Folder structure).

- [ ] Create GitHub, Supabase (Mumbai region), Vercel, Expo and Sentry accounts

- [ ] Install Node, pnpm, Supabase CLI, Docker, EAS CLI

- [ ] Create the monorepo with apps/web, apps/driver, packages/shared, supabase/

- [ ] Add CLAUDE.md with the rules from the Tech Stack doc

- [ ] First deploy of the empty web app to Vercel

**Done when:** pnpm dev runs locally, the Vercel URL loads, and supabase start runs.

### Phase 1 · Database · 1–4 Dec · ~8 h

Uses: Backend Schema (all SQL sections).

- [ ] Migrations 0001 (tables), 0002 (triggers, view, ETA) and 0003 (RLS, RPCs)

- [ ] Seed: one demo org, 2 routes drawn along real roads near your college, 10 stops, 3 buses, 2 drivers

- [ ] Generate types into packages/shared/types.ts

- [ ] Write packages/shared/eta.ts to match eta_seconds

- [ ] Push migrations to the cloud project

**Done when:** inserting fake locations by SQL updates bus_live, marks stop_arrivals, and an anon client can read bus_live but can't insert into locations.

### Phase 2 · Admin panel · 5–9 Dec · ~10 h

Uses: App Flow (Admin), Content Guidelines (Admin copy).

- [ ] Admin sign-in and create_organisation

- [ ] Routes + stops editor on a Leaflet map (draw line, drop pins, reorder)

- [ ] Buses + drivers lists; manage-driver Edge Function (create, reset PIN)

- [ ] Org settings page with rider link and QR code

- [ ] **In parallel:** email or meet your college transport office to ask for a January pilot

**Done when:** you can set up your real college routes from scratch in under 30 minutes, and a second admin account can't see your org.

### Phase 3 · Driver app · 10–16 Dec · ~14 h

Uses: App Flow (Driver), Tech Stack (Expo), Content Guidelines (Driver copy).

- [ ] driver-login Edge Function and login screen

- [ ] Permissions screen: "Allow all the time" plus battery-saver guide

- [ ] Choose bus + route, START, insert trip

- [ ] Background location task (5 s moving, 30 s still) with a foreground notification

- [ ] SQLite offline queue with batch upload of up to 100 points

- [ ] Trip live and Trip summary screens; hold-to-STOP

- [ ] Development build installed on your own Android phone

**Done when:** you walk or ride for 15 minutes with the phone locked, and every point appears in locations with no gap over 60 s. This is the hardest phase; give it a weekend block.

### Phase 4 · Rider app · 17–20 Dec · ~10 h

Uses: App Flow (Rider), Content Guidelines (Rider copy, statuses).

- [ ] /t/\[org\] live map with routes, stops and bus markers

- [ ] Real-time channel per route; pause when the tab is hidden; 10 s polling fallback

- [ ] Pick my stop (saved in the browser) and stop card with ETA

- [ ] Bus detail; Live / Delayed / Offline / Off route / Passed states

- [ ] Loading, empty and reconnecting states

**Done when (Gate 1):** with the driver app running on your phone, a friend's phone shows the bus moving within 3 s of the driver's position, with an ETA to their stop.

### Phase 5 · Alerts, PWA and fleet dashboard · 21–24 Dec · ~8 h

Uses: Backend Schema (Edge Functions, jobs), Content Guidelines (Notifications).

- [ ] Web push: VAPID keys, subscribe-alert, alert settings screen

- [ ] send-alerts function and the pg_cron jobs (alerts, auto-end, purge)

- [ ] PWA manifest, install prompt, iPhone "Add to Home Screen" note

- [ ] Admin live fleet dashboard and force-end trip

- [ ] Driver PWA fallback page (R9)

- [ ] Sentry in the driver app

**Done when:** you get a lock-screen alert about 5 minutes before the bus reaches your saved stop, exactly once.

### Phase 6 · Field test and fixes · 25–27 Dec · ~6 h

Uses: Testing plan below.

- [ ] Ride one full real route (or drive it) with the driver app running

- [ ] Compare predicted vs actual arrival at every stop (stop_arrivals)

- [ ] Fix the top 5 issues; tune the speed floor and the 30 m arrival radius if needed

- [ ] Build the release APK with EAS

**Done when (Gate 2):** median ETA error is 3 minutes or less on the test ride.

## Testing plan

Test the three things that break silently, on real devices: data isolation between organisations, background GPS, and ETA accuracy. AI-written code looks right on screen but often fails exactly here.

| What            | How                                                                                                       | When                      | Pass if                                                              |
|-----------------|-----------------------------------------------------------------------------------------------------------|---------------------------|----------------------------------------------------------------------|
| RLS isolation   | Two admin accounts in two orgs; try to read and edit each other's data; anon tries to insert a location   | Phase 1, again in Phase 2 | Every cross-org read is empty and every write is refused             |
| Bad GPS filter  | Insert points with accuracy 80 m and a 200 km/h jump by SQL                                               | Phase 1                   | Both are dropped; bus_positions unchanged                            |
| ETA maths       | Unit tests for eta.ts: moving, stopped (speed floor), passed stop, off route                              | Phase 1                   | Same results as eta_seconds in SQL                                   |
| Background GPS  | Phone locked 15 min; then with battery saver on; then on a cheap Xiaomi/Redmi phone if you can borrow one | Phase 3                   | No gap over 60 s; on failure, the settings guide fixes it            |
| Offline queue   | Airplane mode for 3 min mid-trip, then back on                                                            | Phase 3                   | All points uploaded in order; the live marker doesn't jump backwards |
| Real-time load  | Open the rider page in 20 browser tabs; then hide them all                                                | Phase 4                   | All update; connections drop when the tabs are hidden                |
| Alerts          | Save a stop, set a 5 min alert, ride towards it                                                           | Phase 5                   | One alert, about 5 min before arrival; none repeated                 |
| Copy and states | Walk every screen against Content Guidelines; force each error state                                      | Phase 5                   | Every string matches; no raw errors shown                            |
| Field test      | One full route, end to end                                                                                | Phase 6                   | Median ETA error ≤ 3 min (Gate 2)                                    |

## Pilot launch and measuring success

The pilot runs four weeks from 4 January 2027, starting with one bus and one driver before rolling out to every bus. It measures the PRD's five success metrics from the first day.

**Before launch (28 Dec – 3 Jan buffer week)**

- [ ] Transport office approval (Gate 3), plus the name of one contact person

- [ ] Set up the real routes, stops, buses and drivers in the admin panel

- [ ] Install the APK on each driver's phone; walk each driver through START, STOP and battery settings in person (about 10 minutes each)

- [ ] Print the QR poster for each stop; prepare a WhatsApp message with the rider link

- [ ] Ask the transport office how many "where is the bus" calls they get per day (baseline)

**Rollout**

| Week   | Scope                                                         | Watch for                                  |
|--------|---------------------------------------------------------------|--------------------------------------------|
| 4 Jan  | 1 bus, 1 friendly driver; link shared with ~20 friends        | Tracking gaps, driver confusion            |
| 11 Jan | All buses; link in all class and hostel groups; QR posters up | Real-time connections near 200; complaints |
| 18 Jan | Normal use; fix the top issues each week                      | ETA error by route                         |
| 25 Jan | Measure and write up results                                  | All five metrics                           |

**Metrics (from the PRD)**

| Metric                   | Target                           | Where to read it                             |
|--------------------------|----------------------------------|----------------------------------------------|
| Weekly active riders     | 100+                             | Vercel Analytics unique visitors on /t/{org} |
| ETA error                | Median ≤ 3 min                   | stop_arrivals: arrived_at − predicted_at     |
| Location freshness       | 95% of updates \< 15 s old       | locations: received_at − recorded_at         |
| Driver uptime            | 90% of trips with no gap \> 60 s | locations gaps per trip                      |
| "Where is the bus" calls | Down 50%                         | Transport office, before vs after            |

The week-4 write-up (with screenshots, the numbers above and one quote from a rider) is what goes on your resume and in your pitch to a second organisation.

## If you fall behind

If a phase runs more than 3 days late, cut scope from the top of this list rather than skipping tests or the field ride. The pilot still works without any of cuts 1–6.

| Order | Cut                       | Saves | Instead                                                       |
|-------|---------------------------|-------|---------------------------------------------------------------|
| 1     | Driver PWA fallback (R9)  | ~2 h  | Help drivers fix battery settings in person                   |
| 2     | Delay notice push         | ~1 h  | Arrival alert only                                            |
| 3     | QR poster generator       | ~1 h  | Make the QR code with any free online generator               |
| 4     | Admin fleet dashboard map | ~2 h  | Table of buses with status only                               |
| 5     | Route drawing tool        | ~3 h  | Draw routes in geojson.io and paste them in                   |
| 6     | Push alerts entirely (R7) | ~5 h  | Ship alerts in pilot week 2                                   |
| —     | **Never cut**             | —     | Background GPS, offline queue, RLS, ETA, statuses, field test |

**Common time sinks to watch:** Android background location (budget a full weekend), getting PostGIS distances right (test with real coordinates early), and polishing UI before the data flow works. Make it work end to end first, then make it pretty.
