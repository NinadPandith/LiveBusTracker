# Rules for AI coding tools

Live Bus Tracker: drivers share GPS from a phone, riders see buses move on a
map with an ETA to their stop. Specs live in `docs/specs/` (PRD, App Flow,
Tech Stack, Content Guidelines, Backend Schema, Implementation Plan); changes
from those specs are recorded in `docs/decisions.md`.

## Layout

- `apps/web` — Next.js: rider pages (`/t/[org]`), admin panel (`/admin`), driver browser fallback (`/drive`)
- `apps/driver` — Expo driver app (Android first)
- `packages/shared` — ETA maths, constants, formatting, i18n strings, shared types
- `supabase/` — migrations, seed, Edge Functions, SQL tests

## Rules

- TypeScript strict mode. No `any`.
- Use the Supabase client from `lib/supabase.ts` in each app; never create new clients.
- Never use the service role key in `apps/web` or `apps/driver`. Only Edge Functions use it.
- Every table has `org_id` (or inherits it from a parent) and RLS. Write the policy in the same migration.
- Shared logic (ETA, constants, formatting) lives in `packages/shared`. If you change ETA maths, change
  `eta_seconds()` in SQL too; tests on both sides pin the behaviour.
- All user-facing text lives in `packages/shared/i18n/en.json` and follows `docs/specs/04-content-guidelines.md`
  (terminology, "6 min", "Arriving", "~8 min", sentence case, no exclamation marks in errors).
- Screens follow `docs/specs/02-app-flow.md`: include loading, empty and error states.
- GPS points go straight into the `locations` table; never add an Edge Function per point (free tier).
- Run `pnpm typecheck`, `pnpm test` and `pnpm db:test` before saying a task is done.

## Check by hand (don't trust the AI here)

- RLS: admin of org A can't see org B's drivers, trips or GPS (`supabase/tests/30_*.sql` covers the basics).
- Background GPS: lock the phone for 10 minutes on a real Android device; points keep arriving.
- ETA: compare predicted vs actual arrival on a real ride (`supabase/queries/metrics.sql`).
- Secrets: search the repo for the service role key before every push.
