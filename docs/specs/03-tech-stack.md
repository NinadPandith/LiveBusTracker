# Tech Stack: Live Bus Tracker

Nov 29, 2026 · @Ninad Pandith M N

This doc picks the tools to build the MVP in Doc and the screens in Doc, all on free tiers and chosen so AI coding tools can build most of it.

## Stack at a glance

Use TypeScript everywhere, with Supabase as the backend, Next.js for the rider and admin web apps, and Expo for the driver app. AI tools have seen more examples of this combination than almost any other, so prompts work on the first try more often.

| Layer             | Tool                                                                                  | Why this one                                                                                   | Used for (PRD)     |
|-------------------|---------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------|--------------------|
| Language          | TypeScript                                                                            | One language for all three apps and the backend functions; types catch AI mistakes early       | All                |
| Rider + admin web | Next.js (App Router) + Tailwind CSS + shadcn/ui                                       | Most common AI-generated web stack; one app serves /t/\[org\] for riders and /admin for admins | R1, R2, R5, R6, R8 |
| Maps              | Leaflet + react-leaflet + OpenStreetMap tiles                                         | Free, no API key, no billing card                                                              | R1, R5             |
| PWA + push        | Serwist (service worker) + Web Push (VAPID keys)                                      | Installable rider app and free push alerts                                                     | R7                 |
| Driver app        | Expo (React Native) + expo-location + expo-task-manager                               | Background GPS when the screen is locked; same TypeScript                                      | R3                 |
| Offline queue     | expo-sqlite on the phone                                                              | Stores points while there's no signal                                                          | R3                 |
| Database          | Supabase Postgres + PostGIS                                                           | Distance-along-route and "near route" checks in SQL                                            | All                |
| Real-time         | Supabase Realtime                                                                     | Pushes new bus positions to open maps; no WebSocket server to write                            | R1                 |
| Auth              | Supabase Auth (email for admins); phone + PIN checked in an Edge Function for drivers | No SMS cost for drivers                                                                        | R3, R5             |
| Server logic      | Supabase Edge Functions (Deno, TypeScript) + pg_cron                                  | GPS ingest, ETA for alerts, auto-end trips, cleanup jobs                                       | R3, R4, R7         |
| Hosting           | Vercel (web), Expo EAS Build (Android APK)                                            | Free tiers, deploy from GitHub                                                                 | —                  |
| Code + CI         | GitHub + GitHub Actions                                                               | Free; type-check and lint on every push                                                        | —                  |
| Errors            | Sentry (free tier)                                                                    | Crash reports from driver phones you can't see                                                 | NFR                |
| AI coding         | Cursor or Claude Code, with v0 / Lovable for first UI drafts                          | Builds most of the code from prompts                                                           | —                  |

## Free tier limits and when to upgrade

The pilot fits in free tiers only if GPS points skip Edge Functions and riders subscribe to their own route; done naively, it would exceed Supabase's limits within days. Estimates assume 20 buses running 6 hours a day, 26 days a month, which comes to about 2.2 million GPS points a month at one point every 5 s.

| Service                                                            | Free limit that matters                      | Naive design                                  | This design                                                                                                                                             | Upgrade when                                               |
|--------------------------------------------------------------------|----------------------------------------------|-----------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------|
| [Supabase](https://supabase.com/pricing) Edge Functions            | 500k calls/month                             | One call per point: ~2.2M, **over**           | Driver app inserts points straight into Postgres (row-level security + a trigger that drops bad GPS); functions only for login, alerts and cron: \< 50k | —                                                          |
| Supabase Realtime                                                  | 200 peak connections; 2M messages/month      | Every rider gets every bus: **over** both     | Riders subscribe only to their route and disconnect when the tab is hidden; ~0.5M messages for 100 daily riders watching 5 min                          | Riders regularly \> 200 at once → Pro, \$25/month          |
| Supabase database                                                  | 500 MB; project pauses after 1 week inactive | 30 days of points: ~2.2M rows, near the limit | Keep raw points 7 days (~0.5M rows), keep trip summaries forever                                                                                        | Need longer history → Pro                                  |
| [Vercel](https://vercel.com/docs/limits/fair-use-guidelines) Hobby | Non-commercial, personal use only            | —                                             | Free student project is fine                                                                                                                            | You charge a college → Pro, or Cloudflare Pages (free)     |
| [Expo EAS](https://expo.dev/pricing)                               | Up to 15 Android builds/month                | —                                             | 4–8 builds during MVP; JS-only fixes ship as EAS Updates, not builds                                                                                    | Out of builds → eas build --local (free)                   |
| OpenStreetMap tiles                                                | Public tile server fair-use policy           | —                                             | Light pilot traffic                                                                                                                                     | Heavy traffic → a free-tier tile provider such as MapTiler |

**If real-time connections still run out**

- Fall back to reading the bus_live view every 10 s over plain HTTP, which doesn't use a real-time slot.

- Show the live connection count on the admin dashboard so you see it coming.

- Recheck these numbers after week 1 of the pilot using Supabase's usage page.

**Avoiding the 1-week pause:** daily trips keep the project active during term. For holidays, a scheduled GitHub Action that calls the Supabase API once a day is the usual workaround; check that Supabase still counts it as activity.

## Setup

Setup takes about an evening: create five free accounts, install four tools, then run one command per app to confirm everything talks to Supabase.

**Accounts (all free)**

- [ ] GitHub: one repository, bus-tracker

- [ ] Supabase: one project in the Mumbai (ap-south-1) region, closest to Indian users

- [ ] Vercel: sign in with GitHub, import the repo later

- [ ] Expo: for EAS Build and Updates

- [ ] Sentry: one project for the driver app

**Install on your computer**

- [ ] Node.js LTS and pnpm (npm i -g pnpm)

- [ ] Supabase CLI (pnpm add -g supabase) and Docker Desktop for the local database

- [ ] EAS CLI (pnpm add -g eas-cli)

- [ ] Cursor or VS Code with Claude Code; Android phone with USB debugging, or Android Studio emulator

**First run**

1.  Create the monorepo: pnpm dlx create-turbo@latest bus-tracker, then replace its sample apps with the folders below.

2.  In apps/web: pnpm dlx create-next-app@latest . --ts --tailwind --app, then pnpm dlx shadcn@latest init.

3.  In apps/driver: pnpm dlx create-expo-app@latest . --template default, then pnpm expo install expo-location expo-task-manager expo-sqlite.

4.  At the root: supabase init, supabase start (local database), then supabase link to your cloud project.

5.  Enable the PostGIS and pg_cron extensions in the first migration.

6.  Copy keys into .env.local files (never commit them):

    - apps/web: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (generate with pnpm dlx web-push generate-vapid-keys)

    - apps/driver: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY, SENTRY_DSN

    - Supabase secrets (supabase secrets set): VAPID_PRIVATE_KEY

7.  Check it works: pnpm dev opens the web app on localhost:3000; pnpm expo run:android installs a development build on your phone (Expo Go can't run background location).

8.  Connect the repo to Vercel with root apps/web; every push to main deploys.

The service role key never goes into either app; only Edge Functions use it.

## Folder structure

One monorepo holds both apps, the database and a shared package, so types and ETA logic are written once and used by web, driver app and backend.

bus-tracker/  
├── apps/  
│ ├── web/ \# Next.js: rider + admin  
│ │ ├── app/  
│ │ │ ├── t/\[org\]/ \# Rider: live map (home)  
│ │ │ │ ├── page.tsx  
│ │ │ │ ├── stop/page.tsx \# Pick my stop  
│ │ │ │ └── bus/\[id\]/page.tsx \# Bus detail + ETA, alert settings  
│ │ │ └── admin/  
│ │ │ ├── login/page.tsx  
│ │ │ ├── page.tsx \# Live fleet dashboard  
│ │ │ ├── routes/ \# Routes + stops editor  
│ │ │ ├── fleet/ \# Buses + drivers  
│ │ │ └── settings/ \# Org settings + link, QR  
│ │ ├── components/  
│ │ │ ├── map/ \# Leaflet map, bus marker, route line  
│ │ │ └── ui/ \# shadcn components  
│ │ ├── lib/  
│ │ │ ├── supabase.ts \# browser + server clients  
│ │ │ ├── realtime.ts \# subscribe per route, pause when hidden  
│ │ │ └── push.ts \# web push subscribe  
│ │ └── public/ \# manifest.json, icons, service worker  
│ └── driver/ \# Expo: driver app  
│ ├── app/ \# Expo Router screens  
│ │ ├── login.tsx  
│ │ ├── permissions.tsx  
│ │ ├── choose.tsx \# Choose bus + route  
│ │ ├── trip.tsx \# Trip live  
│ │ └── summary.tsx  
│ ├── tasks/location-task.ts \# background GPS task  
│ ├── lib/queue.ts \# SQLite offline queue + batch upload  
│ └── app.json \# permissions, foreground service  
├── packages/  
│ └── shared/  
│ ├── types.ts \# generated DB types (supabase gen types)  
│ ├── eta.ts \# ETA maths, used by web + functions  
│ └── constants.ts \# 5 s / 30 s cadence, 60 s / 5 min status  
├── supabase/  
│ ├── migrations/ \# tables, RLS, PostGIS, triggers, cron  
│ ├── functions/  
│ │ ├── driver-login/ \# phone + PIN → session  
│ │ ├── send-alerts/ \# every minute: ETA → web push  
│ │ └── auto-end-trips/ \# 20 min idle at last stop  
│ └── seed.sql \# demo org, 2 routes, 3 buses  
├── .github/workflows/ci.yml \# type-check + lint on push  
├── CLAUDE.md \# rules for AI tools (next section)  
└── turbo.json

Screen files map one-to-one to the screens in the App Flow doc, so a prompt like "build the Pick my stop screen" has an obvious home.

## Vibe coding rules

Let AI write the code, but build in this order, one feature per prompt, and check the five things below by hand, because AI tools get them wrong most often.

**Build order (matches the PRD roadmap)**

1.  Database: "Write Supabase migrations for these tables" (paste the PRD data model), plus RLS, PostGIS and the bad-GPS trigger.

2.  Seed data: a demo org with 2 routes, 10 stops and 3 buses, so every screen has something to show.

3.  Admin routes + stops editor, so you can create real routes.

4.  Driver app: login, permissions, choose bus, background location task, offline queue.

5.  Rider live map with real-time per route.

6.  ETA in packages/shared/eta.ts, then the bus status rules.

7.  Push alerts, PWA install, admin fleet dashboard.

8.  Test ride on a real bus; fix what breaks.

**Put this in CLAUDE.md (or Cursor rules) so every prompt follows it**

\- TypeScript strict mode. No \`any\`.  
- Use Supabase client from lib/supabase.ts; never create new clients.  
- Never use the service role key in apps/web or apps/driver.  
- Every table has org_id and RLS. Write the policy in the same migration.  
- Shared logic (ETA, constants) lives in packages/shared.  
- Screens follow the App Flow doc: include loading, empty and error states.  
- Run \`pnpm typecheck\` before saying a task is done.

**Check by hand (don't trust the AI here)**

- [ ] RLS policies: log in as admin of org A and confirm you can't see org B's buses.

- [ ] Background GPS: lock the phone for 10 minutes on a real Android device and confirm points keep arriving.

- [ ] ETA maths: compare predicted vs actual arrival on a real ride; this is your interview story, so understand it line by line.

- [ ] Secrets: search the repo for the service role key before every push.

- [ ] Usage: open Supabase's usage page after the first pilot week and compare against the free tier table above.

**Note on the PRD:** the PRD and App Flow show GPS points passing through an ingest Edge Function. To stay within the free tier, this stack sends them straight to Postgres with a filtering trigger instead; the data flow is otherwise the same.
