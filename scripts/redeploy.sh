#!/usr/bin/env bash
# Smart local redeploy for the landing_pages service on this machine.
#
# Decides the least work needed and does it:
#   REBUILD  — source / deps / config / a NEXT_PUBLIC_* env var changed
#              (NEXT_PUBLIC_* is inlined at build time) OR .next is missing
#              => `pnpm build` then restart the service.
#   RESTART  — only runtime env changed (DATABASE_URL, secrets, OPENROUTER_*, …)
#              or the service is not running => restart, no rebuild.
#   NOOP     — nothing that affects the running app changed => do nothing.
# Then it checks the app answers 200 on localhost:3000, and exits non-zero if
# not — scripts/ship.sh relies on that to never commit a broken build.
#
# Flags:
#   --pull    `git pull --ff-only` first: deploy what was pushed from elsewhere
#             (e.g. shipped from the Mac, where ship.sh only commits + pushes)
#   --check   print the decision and exit 0, change nothing (dry run)
#   --force   force a full rebuild + restart regardless of hashes
#   --seed    record the current tree/env as already-deployed and exit; use once
#             after a manual `pnpm build` so the next run can report NOOP
#
# Env overrides: SERVICE (default landing-pages), APP_DIR (default this repo),
# SKIP_MIGRATE_CHECK=1 (see the migration gate below).
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
SERVICE="${SERVICE:-landing-pages}"
STATE_DIR="$APP_DIR/.deploy-state"
BUILD_HASH_FILE="$STATE_DIR/build.hash"
ENV_HASH_FILE="$STATE_DIR/runtime-env.hash"
PULL=0
CHECK=0
FORCE=0
SEED=0
for a in "$@"; do
  case "$a" in
    --pull)  PULL=1 ;;
    --check) CHECK=1 ;;
    --force) FORCE=1 ;;
    --seed)  SEED=1 ;;
    *) echo "unknown flag: $a" >&2; exit 2 ;;
  esac
done

cd "$APP_DIR"
if ! systemctl cat "$SERVICE" >/dev/null 2>&1; then
  echo "!! no $SERVICE systemd service on this machine — production is deployed on the server." >&2
  exit 2
fi
mkdir -p "$STATE_DIR"

if [ "$PULL" = 1 ]; then
  echo "==> git pull --ff-only"
  git pull --ff-only
fi

# --- hashes ------------------------------------------------------------------
# Files that change the built output: tracked + untracked-but-not-ignored,
# minus docs / tests / editor config / markdown. Env files are git-ignored, so
# they never appear here; their NEXT_PUBLIC_* lines are folded in separately.
source_manifest() {
  { git ls-files; git ls-files --others --exclude-standard; } 2>/dev/null \
    | grep -vE '^(docs/|tests/|scripts/|\.githooks/|\.claude/|\.cursor/|\.github/|\.deploy-state/)' \
    | grep -vE '(\.md|\.test\.[jt]sx?|\.spec\.[jt]sx?)$' \
    | sort -u
}
nextpublic_env() {
  cat .env.local .env.production.local 2>/dev/null \
    | grep -E '^[[:space:]]*NEXT_PUBLIC_' | sort || true
}
runtime_env() {
  cat .env.local .env.production.local 2>/dev/null \
    | grep -vE '^[[:space:]]*(#|NEXT_PUBLIC_|$)' | sort || true
}
build_hash() {
  { source_manifest | tr '\n' '\0' | xargs -0 -r sha256sum; nextpublic_env; } \
    | sha256sum | awk '{print $1}'
}
runtime_env_hash() { runtime_env | sha256sum | awk '{print $1}'; }

BH="$(build_hash)"
RH="$(runtime_env_hash)"
PREV_BH="$(cat "$BUILD_HASH_FILE" 2>/dev/null || echo none)"
PREV_RH="$(cat "$ENV_HASH_FILE" 2>/dev/null || echo none)"

if [ "$SEED" = 1 ]; then
  printf '%s' "$BH" > "$BUILD_HASH_FILE"
  printf '%s' "$RH" > "$ENV_HASH_FILE"
  echo "seeded deploy state; next run reports NOOP until something changes"
  exit 0
fi

# --- decide ------------------------------------------------------------------
need_build=0
need_restart=0
reasons=()

if [ "$FORCE" = 1 ]; then need_build=1; reasons+=("forced"); fi
if [ ! -d "$APP_DIR/.next" ]; then need_build=1; reasons+=("no .next build present"); fi
if [ "$BH" != "$PREV_BH" ]; then need_build=1; reasons+=("source/deps/config or NEXT_PUBLIC_* changed"); fi
if [ "$RH" != "$PREV_RH" ]; then need_restart=1; reasons+=("runtime env changed"); fi
if ! systemctl is-active --quiet "$SERVICE"; then need_restart=1; reasons+=("service not running"); fi
[ "$need_build" = 1 ] && need_restart=1

if [ "$need_build" = 1 ]; then action=REBUILD
elif [ "$need_restart" = 1 ]; then action=RESTART
else action=NOOP; fi

printf 'decision: %s\n' "$action"
if [ "${#reasons[@]}" -gt 0 ]; then
  printf '  - %s\n' "${reasons[@]}"
fi

if [ "$CHECK" = 1 ]; then exit 0; fi

# --- migration gate ------------------------------------------------------------
# Before the new code starts serving. On 2026-09-23 a phase shipped whose
# migration had never been applied here: production ran new code against an
# old schema for seven hours, and the failure showed up as a 500 on whichever
# request first touched the new column — not as a broken deploy.
#
# Deliberately a REFUSAL, not an auto-apply: a migration can drop a column, and
# the one thing worse than shipping without one is a deploy script quietly
# running a destructive statement on production because a file appeared. A
# pending file that isn't yours is another session's work in progress — ask it
# before applying; once applied its checksum is fixed.
#
# SKIP_MIGRATE_CHECK=1 overrides it — a gate nobody can get past in an
# emergency is a gate that gets deleted instead of used.
if [ "${SKIP_MIGRATE_CHECK:-0}" = 1 ]; then
  echo "==> migration gate SKIPPED (SKIP_MIGRATE_CHECK=1)"
elif ! pnpm --silent db:check; then
  echo "!! refusing to deploy: the database is behind db/migrations (see above)." >&2
  echo "   run 'pnpm db:migrate' then 'pnpm test:db', or set SKIP_MIGRATE_CHECK=1 to override." >&2
  exit 1
fi

# --- act ---------------------------------------------------------------------
case "$action" in
  REBUILD)
    echo "==> pnpm build"
    pnpm build
    echo "==> restart $SERVICE"
    sudo systemctl restart "$SERVICE"
    printf '%s' "$BH" > "$BUILD_HASH_FILE"
    printf '%s' "$RH" > "$ENV_HASH_FILE"
    ;;
  RESTART)
    echo "==> restart $SERVICE (no rebuild)"
    sudo systemctl restart "$SERVICE"
    printf '%s' "$RH" > "$ENV_HASH_FILE"
    # keep build hash in sync in case this is the first run after a manual build
    printf '%s' "$BH" > "$BUILD_HASH_FILE"
    ;;
  NOOP)
    echo "==> nothing to do; $SERVICE is current and running"
    ;;
esac

# --- verify ------------------------------------------------------------------
# Every time, NOOP included: a NOOP over a build that is broken or missing (a
# non-async 'use server' export passes tsc but not the production build) must
# still fail here.
code=""
for _ in $(seq 1 20); do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 http://localhost:3000 || true)"
  [ "$code" = "200" ] && break
  sleep 1
done
echo "local http://localhost:3000 -> ${code:-000}"
if [ "$code" != "200" ]; then
  echo "!! $SERVICE is not serving 200 — treat this deploy as failed" >&2
  exit 1
fi
