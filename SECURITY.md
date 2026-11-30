# Security policy

Live Bus Tracker handles drivers' phone numbers and live locations, so
security reports are welcome and taken seriously.

## Reporting a vulnerability

Please **don't open a public issue**. Use GitHub's private
[**Report a vulnerability**](https://github.com/NinadPandith/LiveBusTracker/security/advisories/new)
form instead. Include what you found, how to reproduce it, and the impact you
expect. You'll get a reply within 7 days.

## Scope

In scope: the web app (`apps/web`), the driver app (`apps/driver`), the
database migrations and row-level security (`supabase/migrations`), and the
Edge Functions (`supabase/functions`).

Especially interesting:
- reading or changing another organisation's data (RLS bypass)
- sending fake bus positions to riders
- reading driver phone numbers, PIN hashes or credentials
- bypassing the driver PIN lockout

## Design notes

- Every table has row-level security; tests in `supabase/tests/` check
  cross-organisation isolation.
- The service role key is used only inside Edge Functions; CI fails if it
  appears in the apps.
- Live positions go out on private real-time channels that clients can read
  but not write.
- Driver PINs are stored as bcrypt hashes; 5 wrong tries lock the account for
  10 minutes.

The public demo uses the seed's well-known demo accounts. Don't put real data
in it.
