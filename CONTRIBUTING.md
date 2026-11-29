# Contributing

## Setup

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local       # fill in after `supabase start`
cp apps/driver/.env.example apps/driver/.env
supabase start                                     # local Supabase in Docker, applies migrations + seed
pnpm dev                                           # web on http://localhost:3000
```

Driver app: `pnpm --filter @bus/driver android` builds a development client on
a connected Android phone (Expo Go can't run background location).

## Before you push

```bash
pnpm typecheck && pnpm lint && pnpm test
pnpm db:test        # needs Postgres 16 + PostGIS + pg_cron locally; CI runs it too
```

## Conventions

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `feat(web): …`, `fix(db): …`.
- Database changes are new files in `supabase/migrations/` — never edit a migration that has been pushed.
- Rules for AI coding tools (and humans) are in [CLAUDE.md](CLAUDE.md).
