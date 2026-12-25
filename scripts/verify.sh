#!/usr/bin/env bash
# Isolated verification for the skydiver beta (#147): backend, web, e2e.
#
#   scripts/verify.sh [backend] [web] [storybook] [e2e] [recovery]   (default: all five)
#
# Faster runs while iterating (the full default run is still what a PR needs):
#   E2E_ARGS="tests/logbook.e2e.ts --project=chromium-320" scripts/verify.sh e2e
#     passes Playwright options through: one file, one device, -g 'test name'...
#     (shell-evaluated: a developer convenience, not for untrusted input).
#   E2E_STACKS=N runs the e2e suite as N Playwright shards side by side, each against its own
#     stack: database, API, mail outbox, reviewer account and three previews (default 2 for a
#     full run, 1 when E2E_ARGS narrows it). Within a stack tests still run one at a time.
#   E2E_PORT_BASE (default 4173) and VERIFY_API_PORT (default 8144): the first stack's preview
#     and API ports; stack i adds 10 * (i - 1) and i - 1. Give a second checkout other values
#     to run its gate at the same time.
#   E2E_WORKERS=N sets parallel browsers within a stack (default 1; see playwright.config.ts).
#   `web` before `e2e` in the same run builds once; e2e alone builds itself.
#
# Never reads the repository .env: backend commands run from an empty temporary
# directory with a cleared environment and generated throwaway secrets.
#
# PostgreSQL (17+), one of:
#   - nothing set: a throwaway cluster is created with `initdb` (on PATH, or PG_BIN)
#     and removed afterwards;
#   - VERIFY_PG_HOST/PORT/USER/PASSWORD for an existing *disposable* server, plus
#     VERIFY_PG_DISPOSABLE=yes. The databases verify_backend, verify_e2e (or
#     verify_e2e_1 to _N with E2E_STACKS), verify_recovery, verify_restored and
#     verify_fresh on it are dropped and recreated; no other database is touched.
#
# CI=true runs `npm ci` before the web stages. Playwright browsers must be installed
# (`npx playwright install chromium webkit`). Nothing here deploys or contacts paid services.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
B="$ROOT/backend"
W="$ROOT/web"
STAGES="${*:-backend web storybook e2e recovery}"
for stage in $STAGES; do
  case "$stage" in backend | web | storybook | e2e | recovery) ;; *) echo "unknown stage: $stage" >&2; exit 2 ;; esac
done

SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/organiser-verify.XXXXXX")
API_PIDS=""
SHARD_PIDS=""
PG_CLUSTER=""
cleanup() {
  local pid
  for pid in $SHARD_PIDS $API_PIDS; do kill "$pid" 2>/dev/null || true; done
  [ -n "$PG_CLUSTER" ] && "$PG_BIN_DIR/pg_ctl" -D "$PG_CLUSTER" stop -m fast >/dev/null 2>&1 || true
  rm -rf "$SCRATCH"
}
trap cleanup EXIT
WEB_BUILT=""
mkdir -p "$SCRATCH/empty"
secret() { openssl rand -hex "${1:-32}"; }
log() { printf '\n== %s\n' "$*"; }

needs_db=no
case " $STAGES " in *" backend "* | *" e2e "* | *" recovery "*) needs_db=yes ;; esac

# ---------------------------------------------------------------- PostgreSQL
if [ "$needs_db" = yes ]; then
  if [ -n "${VERIFY_PG_HOST:-}" ]; then
    if [ "${VERIFY_PG_DISPOSABLE:-}" != yes ]; then
      echo "Set VERIFY_PG_DISPOSABLE=yes to confirm $VERIFY_PG_HOST is disposable." >&2
      exit 2
    fi
    PG_HOST=$VERIFY_PG_HOST PG_PORT=${VERIFY_PG_PORT:-5432}
    PG_USER=${VERIFY_PG_USER:-postgres} PG_PASSWORD=${VERIFY_PG_PASSWORD:-}
  else
    PG_BIN_DIR=${PG_BIN:-$(dirname "$(command -v initdb || echo /missing/initdb)")}
    if [ ! -x "$PG_BIN_DIR/initdb" ]; then
      echo "No VERIFY_PG_HOST and no initdb found (set PG_BIN)." >&2
      exit 2
    fi
    PG_CLUSTER="$SCRATCH/pg"
    PG_HOST=127.0.0.1 PG_PORT=${VERIFY_PG_PORT:-55432} PG_USER=verify
    PG_PASSWORD=$(secret 16)
    printf '%s\n' "$PG_PASSWORD" >"$SCRATCH/pgpass"
    "$PG_BIN_DIR/initdb" -D "$PG_CLUSTER" -U "$PG_USER" --pwfile="$SCRATCH/pgpass" \
      --auth=scram-sha-256 -E UTF8 >/dev/null
    "$PG_BIN_DIR/pg_ctl" -D "$PG_CLUSTER" -l "$SCRATCH/pg.log" \
      -o "-p $PG_PORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=" start >/dev/null
  fi
fi

# Environment file for one database; secrets are generated per run.
backend_env() {
  local db=$1 file="$SCRATCH/env-$1.sh"
  {
    echo "export ENVIRONMENT=local PROJECT_NAME=verify"
    echo "export SECRET_KEY=$(secret 32)"
    echo "export POSTGRES_SERVER=$PG_HOST POSTGRES_PORT=$PG_PORT POSTGRES_USER=$PG_USER"
    echo "export POSTGRES_PASSWORD='$PG_PASSWORD' POSTGRES_DB=$db"
    echo "export FIRST_SUPERUSER=admin@example.com FIRST_SUPERUSER_PASSWORD=$(secret 16)"
  } >"$file"
  echo "$file"
}

# Run a backend command from the empty directory with only the given env file.
in_backend() {
  local env_file=$1
  shift
  (cd "$SCRATCH/empty" && env -i PATH="$PATH" HOME="$HOME" ${CI:+CI=$CI} \
    bash -c ". '$env_file'; $*")
}

# An empty database (no schema), dropped first if it exists.
empty_db() {
  local env_file=$1 db=$2
  in_backend "$env_file" "uv run --project '$B' python -c \"
import os, psycopg
with psycopg.connect(host=os.environ['POSTGRES_SERVER'], port=os.environ['POSTGRES_PORT'],
        user=os.environ['POSTGRES_USER'], password=os.environ['POSTGRES_PASSWORD'],
        dbname='postgres', autocommit=True) as c:
    c.execute('DROP DATABASE IF EXISTS $db WITH (FORCE)')
    c.execute('CREATE DATABASE $db')
\""
}

alembic_cmd() {
  local env_file=$1
  shift
  sed "s#^script_location = .*#script_location = $B/app/alembic#" "$B/alembic.ini" >"$SCRATCH/alembic.ini"
  in_backend "$env_file" "PYTHONPATH='$B' uv run --project '$B' alembic -c '$SCRATCH/alembic.ini' $*"
}

recreate_db() {
  local env_file=$1 db=$2
  empty_db "$env_file" "$db"
  alembic_cmd "$env_file" upgrade head
  in_backend "$env_file" "PYTHONPATH='$B' uv run --project '$B' python -m app.initial_data"
}

# Lint/type gates cover the beta modules plus the legacy modules the beta imports
# (app/models.py for User; app/core for settings and the engine). The rest of the
# legacy backend is unmounted in the beta and not gated (decision 2026-11-03;
# fixing it belongs to #166).
BETA_PY="app/skydiver app/tests/skydiver tests/test_skydiver_health.py tests/test_skydiver_directory_policy.py \
tests/test_skydiver_identity_policy.py tests/test_skydiver_access_policy.py tests/test_skydiver_opportunity_policy.py \
tests/test_skydiver_gear_policy.py tests/test_skydiver_logbook_policy.py tests/test_skydiver_history_policy.py tests/test_skydiver_records_policy.py tests/test_skydiver_import_policy.py tests/test_skydiver_social_policy.py tests/test_skydiver_posts_policy.py \
app/main.py \
app/models.py app/core"

# --------------------------------------------------------------------- stages
stage_backend() {
  log "backend: migrate disposable database verify_backend"
  local env_file
  env_file=$(backend_env verify_backend)
  recreate_db "$env_file" verify_backend
  log "backend: tests"
  in_backend "$env_file" "uv run --project '$B' pytest '$B/tests' '$B/app/tests' -q -p no:cacheprovider --rootdir '$B'"
  log "backend: lint and types (beta modules)"
  (cd "$B" && env -i PATH="$PATH" HOME="$HOME" bash -c \
    "uv run ruff check $BETA_PY && uv run ruff format --check $BETA_PY && uv run mypy $BETA_PY")
}

stage_web() {
  log "web: install, check, unit tests, build"
  (cd "$W" && { [ -z "${CI:-}" ] || npm ci; } && npm run check && npm run test:unit && npm run build && node scripts/budget.ts --migration)
  WEB_BUILT=yes
}

stage_storybook() {
  log "storybook: static build (a broken story fails here)"
  (cd "$W" && { [ -z "${CI:-}" ] || [ -d node_modules ] || npm ci; } && npm run storybook:build)
}

# One isolated e2e stack, $1 of $2: a fresh database (verify_e2e, or verify_e2e_<i> when there
# are several), an API, a mail outbox and a reviewer account. Stack i's previews use ports from
# E2E_PORT_BASE + 10 * (i - 1) and its API VERIFY_API_PORT + i - 1. Leaves the environment of
# its Playwright run in $SCRATCH/e2e-<i>.env.
e2e_stack() {
  local i=$1 n=$2 db=verify_e2e env_file outbox proxy_key api_port port_base
  local idp_port idp_secret idp_test_key session_key
  [ "$n" -gt 1 ] && db="verify_e2e_$i"
  api_port=$((${VERIFY_API_PORT:-8144} + i - 1))
  idp_port=$((${VERIFY_IDP_PORT:-8244} + i - 1))
  port_base=$((${E2E_PORT_BASE:-4173} + 10 * (i - 1)))
  log "e2e: stack $i of $n: fresh database $db, API on :$api_port, test sign-in provider on :$idp_port, previews from :$port_base"
  env_file=$(backend_env "$db")
  outbox="$SCRATCH/outbox-$i"
  proxy_key=$(secret 24)
  idp_secret=$(secret 24)
  idp_test_key=$(secret 24)
  session_key=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')
  mkdir -p "$outbox"
  cat >>"$env_file" <<EOF
export SKYDIVER_REGISTRATION_OPEN=true SKYDIVER_SUBMISSIONS_OPEN=true SKYDIVER_PUBLISHING_OPEN=true SKYDIVER_MAX_ACCOUNTS=1000
export SKYDIVER_WEB_ORIGIN=https://127.0.0.1:$((port_base + 2)) SKYDIVER_WEB_PROXY_KEY=$proxy_key
export SKYDIVER_MAIL_OUTBOX_DIR=$outbox
export SKYDIVER_AUTH_ISSUER=http://127.0.0.1:$idp_port SKYDIVER_AUTH_CLIENT_ID=e2e-web-client
export SKYDIVER_AUTH_CLIENT_SECRET=$idp_secret SKYDIVER_AUTH_RESOURCE=http://127.0.0.1:$api_port
export SKYDIVER_AUTH_ADMIN_URL=http://127.0.0.1:$idp_port/api/v2 SKYDIVER_AUTH_ADMIN_KEY=$idp_test_key
export SKYDIVER_AUTH_PROJECT_ID=e2e SKYDIVER_AUTH_BRANCH_ID=e2e
EOF
  # The local stand-in for Neon (design section 11); sign-in codes go to the same outbox.
  (cd "$SCRATCH/empty" && exec env -i PATH="$PATH" HOME="$HOME" IDP_PORT="$idp_port" \
    IDP_CLIENT_ID=e2e-web-client IDP_CLIENT_SECRET="$idp_secret" IDP_RESOURCE="http://127.0.0.1:$api_port" \
    IDP_OUTBOX="$outbox" IDP_TEST_KEY="$idp_test_key" node "$W/tests/support/identity-provider.ts") \
    >"$SCRATCH/idp-$i.log" 2>&1 &
  API_PIDS="$API_PIDS $!"
  for _ in $(seq 1 20); do
    curl -sf "http://127.0.0.1:$idp_port/health" >/dev/null && break
    sleep 0.25
  done
  curl -sf "http://127.0.0.1:$idp_port/health" >/dev/null || {
    tail -20 "$SCRATCH/idp-$i.log" >&2
    exit 1
  }
  recreate_db "$env_file" "$db"
  (cd "$SCRATCH/empty" && exec env -i PATH="$PATH" HOME="$HOME" bash -c \
    ". '$env_file'; exec uv run --project '$B' uvicorn app.main:app --host 127.0.0.1 --port $api_port --app-dir '$B'") \
    >"$SCRATCH/api-$i.log" 2>&1 &
  API_PIDS="$API_PIDS $!"
  for _ in $(seq 1 60); do
    curl -sf "http://127.0.0.1:$api_port/api/skydiver/v1/health" >/dev/null && break
    sleep 0.5
  done
  curl -sf "http://127.0.0.1:$api_port/api/skydiver/v1/health" >/dev/null || {
    tail -20 "$SCRATCH/api-$i.log" >&2
    exit 1
  }
  # The reviewer signs in once through the test provider (which creates the account); the
  # role is granted by the operator command.
  local reviewer_email reviewer_token
  reviewer_email="reviewer-$(secret 6)@example.com"
  reviewer_token=$(curl -sf -X POST "http://127.0.0.1:$idp_port/test/token" \
    -H 'content-type: application/json' -H "x-test-key: $idp_test_key" \
    -d "{\"email\":\"$reviewer_email\"}" | sed -E 's/.*"access_token":"([^"]+)".*/\1/')
  curl -sf -o /dev/null -X POST "http://127.0.0.1:$api_port/api/skydiver/v1/auth/provider-session" \
    -H "authorization: Bearer $reviewer_token" -H "x-organiser-proxy-key: $proxy_key" \
    -H 'x-organiser-client-ip: 10.99.0.1' -H "x-organiser-signed-in-at: $(date +%s)"
  in_backend "$env_file" "PYTHONPATH='$B' uv run --project '$B' python -m app.skydiver.access.grant reviewer '$reviewer_email'"
  cat >"$SCRATCH/e2e-$i.env" <<EOF
export E2E_API_ORIGIN=http://127.0.0.1:$api_port E2E_MAIL_OUTBOX=$outbox E2E_API_PROXY_KEY=$proxy_key
export E2E_REVIEWER_EMAIL=$reviewer_email
export E2E_PORT_BASE=$port_base
export E2E_IDP_ISSUER=http://127.0.0.1:$idp_port E2E_IDP_CLIENT_ID=e2e-web-client E2E_IDP_CLIENT_SECRET=$idp_secret
export E2E_IDP_TEST_KEY=$idp_test_key E2E_SESSION_KEY=$session_key
EOF
  [ "$n" -gt 1 ] && echo "export E2E_OUTPUT_DIR=test-results/stack-$i" >>"$SCRATCH/e2e-$i.env"
  return 0
}

# Measured 2026-11-14 on an 8-core M3 with other work using about 3.5 cores: one stack used
# about 1.5 cores, its parts waiting on each other; the full suite took about 15 minutes. Two
# stacks took 11.5 minutes including setup. Three left no spare CPU, and slow tests (axe on
# WebKit) ran into their timeouts. Shards never share a database, so no test meets another's
# data mid-run.
stage_e2e() {
  local n=${E2E_STACKS:-} i failed=""
  [ -n "$n" ] || { [ -n "${E2E_ARGS:-}" ] && n=1 || n=2; }
  case "$n" in '' | *[!0-9]* | 0) echo "E2E_STACKS must be a whole number from 1" >&2; exit 2 ;; esac
  for i in $(seq 1 "$n"); do e2e_stack "$i" "$n"; done

  (cd "$W" && { [ -z "${CI:-}" ] || [ -d node_modules ] || npm ci; } &&
    if [ "${WEB_BUILT:-}" != yes ]; then npm run build; fi)
  # E2E_ARGS is shell-evaluated (see the top of this file).
  local run="exec ./node_modules/.bin/playwright test ${E2E_ARGS:-}"
  if [ "$n" -eq 1 ]; then
    log "e2e: Playwright against workerd previews"
    (cd "$W" && bash -c ". '$SCRATCH/e2e-1.env'; $run")
  else
    log "e2e: Playwright against workerd previews, $n shards side by side (output follows each shard)"
    for i in $(seq 1 "$n"); do
      (cd "$W" && exec bash -c ". '$SCRATCH/e2e-$i.env'; $run --shard=$i/$n --pass-with-no-tests") \
        >"$SCRATCH/e2e-$i.log" 2>&1 &
      SHARD_PIDS="$SHARD_PIDS $!"
    done
    i=0
    for pid in $SHARD_PIDS; do
      i=$((i + 1))
      wait "$pid" || failed="$failed $i"
      log "e2e: shard $i of $n"
      cat "$SCRATCH/e2e-$i.log"
    done
    SHARD_PIDS=""
    [ -z "$failed" ] || { echo "e2e: shard(s)$failed failed (output above)" >&2; exit 1; }
  fi
  if grep -q 'HTTP/1.1" 5' "$SCRATCH"/api-*.log; then
    echo "API answered 5xx during e2e:" >&2
    grep 'HTTP/1.1" 5' "$SCRATCH"/api-*.log >&2
    exit 1
  fi
}

# Local recovery drill (#161): backup/restore with pg_dump/pg_restore and a full
# migration round trip, on disposable databases. Production backup destination,
# schedule, encryption and key custody are not exercised here.
stage_recovery() {
  local src dst fresh tools pg manifest
  tools=${PG_BIN_DIR:-$(dirname "$(command -v pg_dump || echo /missing/pg_dump)")}
  [ -x "$tools/pg_dump" ] || { echo "pg_dump not found (set PG_BIN)" >&2; exit 2; }
  pg="-h $PG_HOST -p $PG_PORT -U $PG_USER"
  src=$(backend_env verify_recovery)
  # One configuration for every database of the drill, as a real restore would use.
  dst="$SCRATCH/env-verify_restored.sh" fresh="$SCRATCH/env-verify_fresh.sh"
  sed 's/POSTGRES_DB=verify_recovery/POSTGRES_DB=verify_restored/' "$src" >"$dst"
  sed 's/POSTGRES_DB=verify_recovery/POSTGRES_DB=verify_fresh/' "$src" >"$fresh"
  manifest="$SCRATCH/recovery.json"
  local drill="PYTHONPATH='$B' uv run --project '$B' python -m app.tests.skydiver.recovery"

  log "recovery: seed verify_recovery through the API"
  recreate_db "$src" verify_recovery
  in_backend "$src" "$drill seed '$manifest'"
  in_backend "$src" "$drill snapshot" >"$SCRATCH/before.json"

  log "recovery: pg_dump (custom format), restore into an empty database"
  PGPASSWORD=$PG_PASSWORD "$tools/pg_dump" $pg -Fc -f "$SCRATCH/backup.dump" verify_recovery
  empty_db "$dst" verify_restored
  PGPASSWORD=$PG_PASSWORD "$tools/pg_restore" $pg --exit-on-error --no-owner \
    -d verify_restored "$SCRATCH/backup.dump"
  in_backend "$dst" "$drill snapshot" >"$SCRATCH/after.json"
  diff -u "$SCRATCH/before.json" "$SCRATCH/after.json" || {
    echo "restored data differs from the backup source" >&2
    exit 1
  }
  in_backend "$dst" "$drill seeded '$SCRATCH/after.json'"
  # The restored schema itself equals the source schema (before any round trip).
  # Restore re-parses CHECK constraints and PostgreSQL deparses varchar IN-lists with
  # an equivalent but differently cast ARRAY; on CHECK lines only, casts and
  # parentheses are dropped before comparing. Every other line must match exactly.
  local db
  for db in verify_recovery verify_restored; do
    PGPASSWORD=$PG_PASSWORD "$tools/pg_dump" $pg --schema-only --no-owner --no-privileges "$db" |
      grep -v '^\\\(un\)\?restrict ' |
      sed -e '/ CHECK /s/::character varying//g' -e '/ CHECK /s/::text\[\]//g' \
        -e '/ CHECK /s/::text//g' -e '/ CHECK /s/[()]//g' >"$SCRATCH/restored-$db.sql"
  done
  diff -u "$SCRATCH/restored-verify_recovery.sql" "$SCRATCH/restored-verify_restored.sql" || {
    echo "restored schema differs from the backup source" >&2
    exit 1
  }
  log "recovery: the restored database behaves like the source at backup time"
  in_backend "$dst" "$drill check '$manifest'"

  # Deletions and revocations made after the backup reach the restored copy only
  # through the erasure ledger, exported from the source as an operator would.
  log "recovery: erase after the backup, export the ledger, replay it on the restored copy"
  local ledger="PYTHONPATH='$B' uv run --project '$B' python -m app.skydiver.recovery.ledger"
  in_backend "$src" "$drill erase '$manifest'"
  in_backend "$src" "$ledger export '$SCRATCH/ledger.jsonl'"
  in_backend "$dst" "$ledger apply '$SCRATCH/ledger.jsonl'"
  in_backend "$dst" "$drill replayed '$manifest'"
  # The first replay added the file's entries to the restored ledger, so a second
  # replay finds every entry already held and changes nothing (sessions included).
  # An entry that cannot apply (a block between people who do not exist) makes the
  # replay exit 1 and is not marked as held, so every later replay reports it again.
  local stray=00000000-0000-4000-8000-0000000000aa nobody=00000000-0000-4000-8000-0000000000
  printf '{"id":"%s","recorded_at":"2026-11-08T00:00:00+00:00","action":"insert","table":"skydiver_block","key":{"blocker_person_id":"%sb1","blocked_person_id":"%sb2"},"values":{"blocker_person_id":"%sb1","blocked_person_id":"%sb2","created_at":"2026-11-08T00:00:00+00:00"}}\n' \
    "$stray" "$nobody" "$nobody" "$nobody" "$nobody" >"$SCRATCH/unresolvable.jsonl"
  in_backend "$dst" "$drill snapshot" >"$SCRATCH/replayed-1.json"
  local attempt
  for attempt in 1 2; do
    if in_backend "$dst" "$ledger apply '$SCRATCH/ledger.jsonl' '$SCRATCH/unresolvable.jsonl'" \
      >"$SCRATCH/apply-$attempt.json"; then
      echo "a replay with an unresolvable entry exited 0" >&2
      exit 1
    fi
    grep -q "$stray insert skydiver_block: 23503" "$SCRATCH/apply-$attempt.json" || {
      echo "replay $attempt did not report the unresolvable entry" >&2
      cat "$SCRATCH/apply-$attempt.json" >&2
      exit 1
    }
  done
  in_backend "$dst" "$drill snapshot" >"$SCRATCH/replayed-2.json"
  diff -u "$SCRATCH/replayed-1.json" "$SCRATCH/replayed-2.json" || {
    echo "a second ledger replay changed the restored database" >&2
    exit 1
  }

  # c6459ca8ce2a is the last legacy migration; every beta migration after it is
  # downgraded here with the restored data present. Legacy downgrades below it are
  # not supported (the template's unnamed foreign keys; legacy is #166).
  log "recovery: downgrade every beta migration of the restored database, upgrade, compare schema"
  alembic_cmd "$dst" downgrade c6459ca8ce2a
  alembic_cmd "$dst" upgrade head
  recreate_db "$fresh" verify_fresh
  for db in verify_restored verify_fresh; do
    # \restrict lines carry a random key per dump; everything else must match.
    PGPASSWORD=$PG_PASSWORD "$tools/pg_dump" $pg --schema-only --no-owner --no-privileges "$db" |
      grep -v '^\\\(un\)\?restrict ' >"$SCRATCH/schema-$db.sql"
  done
  diff -u "$SCRATCH/schema-verify_fresh.sql" "$SCRATCH/schema-verify_restored.sql" || {
    echo "schema after downgrade/upgrade differs from a fresh migration" >&2
    exit 1
  }
}

for stage in $STAGES; do "stage_$stage"; done
log "verify: passed ($STAGES)"
