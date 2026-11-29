#!/usr/bin/env bash
# Runs every migration, the seed and the SQL tests against a throwaway local
# Postgres 16 with PostGIS and pg_cron. No Supabase or Docker needed.
#
#   pnpm db:test
#
# Needs: postgresql-16, postgresql-16-postgis-3, postgresql-16-cron
#   (Ubuntu/Debian: sudo apt-get install postgresql-16-postgis-3 postgresql-16-cron)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PG_BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
PORT="${PGTEST_PORT:-54329}"
WORK="$(mktemp -d)"
RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  # initdb refuses to run as root.
  chown postgres "$WORK"
  RUN_AS=(runuser -u postgres --)
fi

cleanup() {
  "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

"${RUN_AS[@]}" "$PG_BIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
cat >> "$WORK/data/postgresql.conf" <<CONF
port = $PORT
unix_socket_directories = '$WORK'
listen_addresses = ''
shared_preload_libraries = 'pg_cron'
cron.database_name = 'postgres'
fsync = off
CONF
"${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -l "$WORK/pg.log" -w start >/dev/null

PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)
"${PSQL[@]}" -c "alter database postgres set search_path = \"\$user\", public, extensions" >/dev/null

run() {
  echo "  · $(basename "$1")"
  "${PSQL[@]}" -f "$1" >/dev/null
}

echo "Supabase stand-in"
run "$ROOT/supabase/tests/00_supabase_shim.sql"
echo "Migrations"
for f in "$ROOT"/supabase/migrations/*.sql; do run "$f"; done
echo "Seed"
run "$ROOT/supabase/seed.sql"
echo "Tests"
for f in "$ROOT"/supabase/tests/${DB_TEST_ONLY:-[1-9]}*.sql; do
  echo "  · $(basename "$f")"
  "${PSQL[@]}" -o /dev/null -f "$f" 2>&1 | sed -E "s/^psql:[^ ]+ NOTICE:  /      /"
done
echo "All database tests passed."
