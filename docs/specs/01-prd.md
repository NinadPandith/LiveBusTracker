# PRD: Live Bus Tracker

Nov 29, 2026 · @Ninad Pandith M N

## Overview

We will ship a live bus tracker in 2 weeks: drivers share GPS from a phone app, riders see buses move on a map with an ETA to their stop. It launches as a pilot on one college's shuttles, but is built multi-tenant so the same product serves colleges, schools, companies and city operators later.

**Problem.** Riders wait at stops with no idea where the bus is. They leave early, miss buses, or call drivers. Transport offices answer the same "where is the bus?" calls every day.

**Decisions made for this PRD**

| Question       | Decision                                                        | Why                                                                    |
|----------------|-----------------------------------------------------------------|------------------------------------------------------------------------|
| Who is it for? | All fleet types, piloted on one college (5–20 buses)            | Small pilot gets real users fast; multi-tenant design avoids a rewrite |
| GPS source     | Driver phone app (Expo / React Native) with background location | Keeps sending when the screen locks; no hardware cost                  |
| Fallback GPS   | Web page (PWA) with screen kept awake                           | Works on day 1 for any driver phone                                    |
| Later GPS      | Hardware trackers via a webhook                                 | Cities and big fleets already own these                                |
| Timeline       | MVP in 2 weeks, pilot in week 3                                 | Fastest path to real users and resume metrics                          |

## Goals, non-goals and success metrics

The pilot succeeds if 100+ riders use it weekly and ETAs land within 3 minutes of actual arrival.

**Goals**

- Riders see every active bus live, updated every 5–10 seconds.

- Riders get an ETA to their chosen stop.

- Riders get a push alert when their bus is about 5 minutes away.

- Admins set up routes, stops, buses and drivers without code.

**Non-goals for the MVP**

- Ticketing or payments.

- Seat availability or passenger counting.

- Route optimisation or scheduling tools.

- Native iOS rider app (riders use the web/PWA).

**Success metrics (pilot, weeks 3–6)**

| Metric                   | Target                     | How measured                                           |
|--------------------------|----------------------------|--------------------------------------------------------|
| Weekly active riders     | 100+                       | Unique devices opening the map                         |
| ETA error                | Median ≤ 3 min             | Predicted vs actual stop arrival, logged automatically |
| Location freshness       | 95% of updates \< 15 s old | Server timestamp minus GPS timestamp                   |
| Driver uptime            | 90% of trips fully tracked | Trips with no gap \> 60 s                              |
| "Where is the bus" calls | Down 50%                   | Ask the transport office before and after              |

## Users

Three roles use the product; riders are the largest group and drive every metric.

| Role   | Who                                                   | Main need                                        | Uses                           |
|--------|-------------------------------------------------------|--------------------------------------------------|--------------------------------|
| Rider  | Students, staff, employees, parents, public           | Know when the bus reaches my stop                | Web/PWA map, no install needed |
| Driver | Shuttle or cab driver, often on a basic Android phone | Start sharing with one tap, then forget about it | Driver app (Android first)     |
| Admin  | Transport office, fleet manager                       | Set up routes and see which buses are running    | Web admin panel                |

**Key rider story:** "I'm in my hostel room. I open the link, pick my stop, and see the bus is 7 minutes away, so I leave in 3."

**Key driver story:** "I open the app, pick my bus and route, tap Start. I put the phone in the holder and drive."

## MVP features and requirements

The MVP is P0 only; P1 ships in week 2 if time allows, and P2 waits for after the pilot.

| ID  | Feature                  | Requirement                                                                                                                                                     | Priority |
|-----|--------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------|----------|
| R1  | Live map                 | Rider map shows each active bus as a marker that moves within 10 s of the driver's position; route line and stops drawn                                         | P0       |
| R2  | Stop ETA                 | Rider picks a stop and sees minutes to arrival for the next bus on that route                                                                                   | P0       |
| R3  | Driver app               | Driver logs in with phone + PIN, picks bus and route, taps Start/Stop; GPS sent every 5 s while moving, 30 s while stopped, including when the screen is locked | P0       |
| R4  | Bus status               | Bus shows "Live", "Delayed" (no update 60 s) or "Offline" (no update 5 min)                                                                                     | P0       |
| R5  | Admin panel              | Admin creates organisation, routes, stops (pin on map), buses and drivers                                                                                       | P0       |
| R6  | Rider access             | Riders open a public link per organisation; no login needed to view                                                                                             | P0       |
| R7  | Near-stop alert          | Web push when the chosen bus is about 5 min from the saved stop                                                                                                 | P1       |
| R8  | Admin live view          | Admin sees all buses, last update time and the driver on each                                                                                                   | P1       |
| R9  | PWA fallback for drivers | Browser page that sends GPS while kept open, for drivers who can't install the app                                                                              | P1       |
| R10 | Private organisations    | Rider login by org email domain (e.g. college email) for companies and schools                                                                                  | P2       |
| R11 | Trip history             | Replay past trips; on-time report per route                                                                                                                     | P2       |
| R12 | Hardware trackers        | Accept location from GPS devices through a webhook                                                                                                              | P2       |
| R13 | Regional languages       | Hindi and other Indian languages for the rider UI                                                                                                               | P2       |

## Tech architecture and stack

One Supabase backend receives every GPS point, stores it, and pushes it live to riders; no custom WebSocket server is needed.

![system architecture · 4 clients, 1 backend](images/prd-architecture.png)

system architecture · 4 clients, 1 backend

Drivers write points through an Edge Function that filters bad GPS; riders subscribe to the Realtime channel for their organisation.

| Layer       | Choice                                                       | Why                                       |
|-------------|--------------------------------------------------------------|-------------------------------------------|
| Driver app  | Expo (React Native) + expo-location, expo-task-manager       | Background GPS on Android; one codebase   |
| Rider app   | Next.js PWA + Leaflet + OpenStreetMap tiles                  | Free maps, no install, works on any phone |
| Admin panel | Same Next.js app, /admin routes                              | One deploy                                |
| Backend     | Supabase: Postgres + PostGIS, Realtime, Auth, Edge Functions | Real-time and auth built in; free tier    |
| Push alerts | Web Push (VAPID) from an Edge Function                       | Free; no Firebase needed for web          |
| Hosting     | Vercel (web), Expo EAS (APK build)                           | Free tiers                                |
| Monitoring  | Sentry free tier                                             | Catch crashes in driver app               |

## Data model

Eight Postgres tables cover the MVP; every row carries org_id so one deployment serves many organisations.

| Table         | Key columns                                                        | Notes                                                 |
|---------------|--------------------------------------------------------------------|-------------------------------------------------------|
| organisations | id, name, type (college / school / company / city), slug, timezone | slug makes the public rider link, e.g. /t/abc-college |
| routes        | id, org_id, name, colour, path (line geometry)                     | Path drawn by the admin on the map                    |
| stops         | id, org_id, name, lat, lng                                         | Shared between routes                                 |
| route_stops   | route_id, stop_id, sequence, distance_along_route_m                | Distance is pre-computed once; ETA uses it            |
| buses         | id, org_id, label, plate_number                                    |                                                       |
| drivers       | id, org_id, name, phone, pin_hash                                  |                                                       |
| trips         | id, bus_id, driver_id, route_id, started_at, ended_at, status      | One row per Start…Stop                                |
| locations     | trip_id, lat, lng, speed, heading, accuracy, recorded_at           | High-volume; keep 30 days, then delete                |

A bus_live view (latest location per active trip) feeds the rider map. Row-level security limits each admin to their own organisation.

## ETA logic, edge cases and non-functional requirements

ETA = remaining distance along the route ÷ the bus's recent average speed, which is accurate enough for the 3-minute target.

**ETA steps**

1.  Snap the bus's latest point to the nearest spot on its route line.

2.  Remaining distance = stop's distance_along_route_m minus the bus's distance along the route.

3.  Speed = average over the last 2 minutes; if under 10 km/h, use the route's typical speed (default 20 km/h) so a short stop doesn't blow up the ETA.

4.  ETA minutes = distance ÷ speed, rounded up; show "Arriving" under 1 min and "Passed" if the bus is beyond the stop.

5.  Log predicted vs actual arrival at each stop to measure ETA error.

**Edge cases**

- GPS jumps: drop any point implying speed \> 120 km/h from the previous one, or with accuracy worse than 50 m.

- No signal: driver app queues points offline and uploads them when back online; rider map shows "Delayed".

- Driver forgets to tap Stop: auto-end the trip after 20 min stationary at the last stop.

- Two drivers on one bus: only one active trip per bus is allowed.

- Bus off route: if more than 200 m from the route line for 2 min, show "Off route" and hide the ETA.

**Non-functional requirements**

| Area    | Requirement                                                                            |
|---------|----------------------------------------------------------------------------------------|
| Latency | Driver point to rider screen in under 3 s                                              |
| Battery | Driver app uses ≤ 8% battery per hour (5 s updates when moving, 30 s when still)       |
| Data    | ≤ 5 MB per driver per day                                                              |
| Scale   | 20 buses and 2,000 concurrent riders for the pilot; design for 500 buses               |
| Privacy | Location only shared during an active trip; driver phone numbers never shown to riders |
| Cost    | ₹0/month on free tiers for the pilot                                                   |

## Roadmap and risks

Build takes 2 weeks, the pilot starts in week 3, and weeks 4–6 prove the metrics before a second organisation.

![roadmap · 4 phases, 3 gates](images/prd-roadmap.png)

roadmap · 4 phases, 3 gates

Each diamond is a gate: the next phase starts only when its condition is met.

**Risks**

| Risk                                                                               | Impact                       | Mitigation                                                                                  |
|------------------------------------------------------------------------------------|------------------------------|---------------------------------------------------------------------------------------------|
| Android kills the driver app in the background (Xiaomi, Oppo, Vivo battery savers) | Buses disappear from the map | Foreground service notification; in-app guide to disable battery optimisation; PWA fallback |
| Drivers forget to tap Start                                                        | No tracking for that trip    | Auto-start when the phone moves along a known route at a scheduled time; admin alert        |
| College doesn't approve the pilot                                                  | No real users                | Start with one friendly driver; show the working demo to the transport office               |
| Poor GPS in dense areas                                                            | Jumpy markers, wrong ETA     | Accuracy filter, snap to route, smooth over the last 3 points                               |
| Free-tier limits hit                                                               | App slows or stops           | Send 5 s updates only while moving; delete locations after 30 days                          |

**Open questions**

- [ ] Which college and transport office contact runs the pilot?

- [ ] Do drivers use their own phones, or does the college provide one per bus?

- [ ] Product name for the pilot launch.
