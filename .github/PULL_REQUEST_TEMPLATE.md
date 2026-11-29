## What changed

<!-- One or two sentences. Link the PRD requirement (R1–R13) if there is one. -->

## How it was tested

- [ ] `pnpm typecheck && pnpm lint && pnpm test`
- [ ] `pnpm db:test` (if `supabase/` changed)
- [ ] On a real phone (if driver app or rider page changed)

## Checklist

- [ ] New tables have `org_id` and RLS in the same migration
- [ ] New strings are in `packages/shared/i18n/en.json` and follow the Content Guidelines
- [ ] ETA changes are made in both `packages/shared/src/eta.ts` and SQL
- [ ] No secrets or service role key in `apps/`
