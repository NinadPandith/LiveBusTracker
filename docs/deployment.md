# Deployment

Everything runs on free tiers (Tech Stack doc). Set up once; after that every
push to `main` deploys the web app, migrations go out with `supabase db push`,
and driver app JavaScript fixes ship as EAS Updates.

## 1. Supabase (Mumbai region)

1. Create a project at [supabase.com](https://supabase.com) in **ap-south-1 (Mumbai)**.
2. Link and push the schema from the repo root:
   ```bash
   supabase login
   supabase link --project-ref <project-ref>
   supabase db push
   ```
   This creates the tables, triggers, RLS and the three scheduled jobs. The
   seed file is **not** pushed to the cloud; set up your real org in the admin panel.
3. In the SQL editor, store the two secrets the `send-alerts` job needs:
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
   select vault.create_secret('<service-role-key>', 'service_role_key');
   ```
4. Generate web push keys and give the private key to the functions:
   ```bash
   pnpm dlx web-push generate-vapid-keys
   supabase secrets set VAPID_PUBLIC_KEY=<public> VAPID_PRIVATE_KEY=<private> VAPID_SUBJECT=mailto:<transport-office-email>
   ```
5. Deploy the Edge Functions:
   ```bash
   supabase functions deploy driver-login
   supabase functions deploy manage-driver
   supabase functions deploy subscribe-alert
   supabase functions deploy send-alerts
   ```
6. **Authentication → URL configuration:** set the site URL to your Vercel URL
   and add `https://<your-app>.vercel.app/admin` as a redirect URL.
7. **Realtime → Settings:** you can turn "Allow public access" off. Riders use
   private channels authorised by the `riders_receive_route_broadcasts` policy
   (docs/decisions.md D1).

### Or: everything in one step over HTTPS

Where `supabase db push` can't connect to the database (some networks and
cloud sandboxes block direct Postgres connections), one script does steps 2–6
through the Supabase Management API:

```bash
SUPABASE_ACCESS_TOKEN=<token> python3 scripts/deploy-supabase.py --project-ref <project-ref> --seed
```

`--seed` loads the demo org (testing only). Re-run with
`--site-url https://<your-app>.vercel.app` after the first Vercel deploy. It
prints the three `NEXT_PUBLIC_*` values for Vercel, and is safe to re-run.

## 2. Vercel (web: riders, admins, driver browser fallback)

1. Import the GitHub repo, set **Root Directory** to `apps/web`, and under
   **Settings → Environments → Production → Branch Tracking** set the production
   branch to `main`. Every push to `main` then deploys the live site; other
   branches get preview URLs.
2. Environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
3. Turn on **Analytics** (weekly active riders metric).

Vercel Hobby is for non-commercial use. If the college pays for the service,
move to Vercel Pro or Cloudflare Pages.

## 3. Expo EAS (driver app APK)

```bash
cd apps/driver
cp .env.example .env    # fill in the Supabase URL and anon key
eas login
eas init                # creates the EAS project; put its id in EAS_PROJECT_ID
eas build --platform android --profile preview
```

Install the APK on each driver's phone (it isn't on the Play Store). For
JavaScript-only fixes, `eas update --channel preview` avoids a new build
(free tier: 15 Android builds a month). Out of builds: `eas build --local`.

Optional crash reports: create a Sentry project and set `EXPO_PUBLIC_SENTRY_DSN`
(plus `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` in EAS secrets for
source maps).

## 4. After the first pilot week

Open Supabase → **Usage** and compare with the free-tier table in
[`specs/03-tech-stack.md`](specs/03-tech-stack.md). If the database passes
350 MB, cut location retention to 3 days in `purge_old_data()`. If peak
real-time connections pass ~200, riders fall back to 10-second polling
automatically; upgrade to Pro if that happens daily.

## Secrets checklist

- The service role key exists only in Supabase (Vault + function env). Never in
  `apps/web`, `apps/driver`, `.env` files in git, or CI logs.
- `.env*` files are git-ignored; only `.env.example` files are committed.
