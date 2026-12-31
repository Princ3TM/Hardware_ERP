#!/usr/bin/env bash
# A throwaway PostgreSQL database: stand-in for Supabase, migrations, then the money and permission tests.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; D=/tmp/buildforge-pg; PORT=54350; BIN="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"; R=""; [ "$(id -u)" = 0 ] && R="runuser -u postgres --"
stop() { $R "$BIN/pg_ctl" -D $D stop -m fast >/dev/null 2>&1 || true; }; stop; rm -rf $D; mkdir -p $D; [ -n "$R" ] && chown postgres $D
$R "$BIN/initdb" -D $D -U postgres --auth=trust >/dev/null; $R "$BIN/pg_ctl" -D $D -o "-p $PORT -k /tmp" -l $D/log start >/dev/null; [ -z "${KEEP:-}" ] && trap stop EXIT
for f in "$ROOT/scripts/shim.sql" "$ROOT"/supabase/migrations/*.sql; do psql -h /tmp -p $PORT -U postgres -v ON_ERROR_STOP=1 -q -X -1 -f "$f"; done
PORT=$PORT node "$ROOT/supabase/tests/run.mjs"
