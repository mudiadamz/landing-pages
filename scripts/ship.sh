#!/usr/bin/env bash
# The after-code routine, in one command:
#   0. refuse if the database is behind db/migrations
#   1. rebuild + restart the running service, doing the least work needed
#      (scripts/redeploy.sh: REBUILD / RESTART / NOOP)
#   2. commit — the pre-commit hook bumps package.json's version automatically,
#      so "increase the version" happens here; author is Adam, no Claude trailer
#   3. push to origin with retry/backoff on network errors
#
#   scripts/ship.sh "commit message" <path>...        commit these files, as they are now
#   scripts/ship.sh "commit message" --patch <file>   commit exactly this patch (your hunks)
#   scripts/ship.sh "commit message"                  commit what is already staged
#
# Order matters: the rebuild runs FIRST and `set -e` stops the whole routine if
# it fails, so a broken build is never committed or pushed. If there is nothing
# to commit it still (re)deploys and pushes any commits already ahead of origin.
#
# Several sessions work in this checkout at once (CLAUDE.md → "Beberapa sesi
# sekaligus"), so:
#   - It never stages everything. It used to `git add -A`, which put every other
#     session's half-done edits into this commit under this message.
#   - Given paths or a patch, it stages them into a PRIVATE index built from
#     HEAD, not the shared one. The index is shared by every session in the
#     checkout too: whatever one session staged, the next commit by anyone
#     would carry. A private index can't pick up a peer's staging, or disturb it.
#   - It takes a lock: a second ship waits, instead of running a second
#     `pnpm build` into the same .next and racing for .git/index.lock.
#   - The BUILD is still the working tree, peers' unfinished edits included —
#     it lists them, so what is serving and what is committed never differ
#     silently.
#
# SHIP_NO_COMMIT=1  deploy + push without committing anything.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

MSG="${1:-}"
if [ -z "$MSG" ]; then
  echo "usage: scripts/ship.sh \"commit message\" [<path>... | --patch <file>]" >&2
  exit 2
fi
shift
PATCH=""
if [ "${1:-}" = "--patch" ]; then
  PATCH="${2:-}"
  [ -f "$PATCH" ] || { echo "ship: --patch needs a patch file" >&2; exit 2; }
  PATCH="$(cd "$(dirname "$PATCH")" && pwd)/$(basename "$PATCH")"
  shift 2
  [ "$#" -eq 0 ] || { echo "ship: --patch takes no paths besides the patch" >&2; exit 2; }
fi

# --- one ship at a time --------------------------------------------------------
# A mkdir lock, because flock is not on macOS. A lock whose owner is gone (a
# killed ship) is taken over; one held by a live ship is waited for.
LOCK="$(git rev-parse --git-path ship.lock)"
INDEX="$(git rev-parse --git-path "ship-index.$$")"
waited=0
until mkdir "$LOCK" 2>/dev/null; do
  owner="$(cat "$LOCK/pid" 2>/dev/null || true)"
  if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then
    echo "==> taking over the ship lock left by pid $owner, which is no longer running"
    rm -rf "$LOCK"
    continue
  fi
  if [ "$waited" -ge "${SHIP_LOCK_WAIT:-900}" ]; then
    echo "!! gave up after ${waited}s waiting for another ship (pid ${owner:-?})." >&2
    echo "   if no ship is running, remove $LOCK" >&2
    exit 1
  fi
  [ $((waited % 30)) -eq 0 ] && echo "==> another ship is running (pid ${owner:-?}); waiting for it"
  sleep 2
  waited=$((waited + 2))
done
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK" "$INDEX"' EXIT

# --- what this commit is -------------------------------------------------------
# Decided FIRST, before the build, so the commit is what was built and
# health-checked — not whatever the tree holds once the build is done.
PRIVATE=0
if [ -n "$PATCH" ] || [ "$#" -gt 0 ]; then
  PRIVATE=1
  GIT_INDEX_FILE="$INDEX" git read-tree HEAD
  if [ -n "$PATCH" ]; then
    GIT_INDEX_FILE="$INDEX" git apply --cached "$PATCH"
  else
    # -A with a pathspec: new, changed and deleted files — of THESE paths only.
    GIT_INDEX_FILE="$INDEX" git add -A -- "$@"
  fi
fi
# git, against the index this commit is made from.
cgit() {
  if [ "$PRIVATE" = 1 ]; then GIT_INDEX_FILE="$INDEX" git "$@"; else git "$@"; fi
}
BASE="$(git rev-parse HEAD)"

staged="$(cgit diff --cached --name-status)"
# Second porcelain column = working tree vs that index: in the build, not in the commit.
others="$(cgit status --porcelain | grep -E '^.[^ ]' || true)"

if [ "${SHIP_NO_COMMIT:-0}" != "1" ] && [ -z "$staged" ] && [ -n "$others" ]; then
  if [ "$PRIVATE" = 1 ]; then
    echo "!! what you named has no changes against HEAD." >&2
  else
    echo "!! nothing is staged, but the tree has changes:" >&2
    printf '%s\n' "$others" | sed 's/^/     /' >&2
  fi
  echo "   name YOUR files:   scripts/ship.sh \"msg\" <path>..." >&2
  echo "   or YOUR hunks:     scripts/ship.sh \"msg\" --patch <file>   (a file a peer also edits)" >&2
  echo "   other sessions' unfinished edits live in this tree too; ship.sh won't guess which are yours." >&2
  echo "   to deploy + push without committing: SHIP_NO_COMMIT=1" >&2
  exit 1
fi
if [ -n "$staged" ] && [ "${SHIP_NO_COMMIT:-0}" != "1" ]; then
  echo "==> this commit:"
  printf '%s\n' "$staged" | sed 's/^/     /'
fi
if [ -n "$others" ]; then
  echo "==> in the build but NOT in this commit (another session's work in progress, or yours not named):"
  printf '%s\n' "$others" | sed 's/^/     /'
fi

# 0. Migration gate — FIRST, before the new code starts serving.
#
# On 2026-09-23 a phase shipped whose migration had never been applied here:
# production ran new code against an old schema for seven hours. It happened to
# be harmless, which is exactly why it went unnoticed — the failure mode is a
# 500 on whichever request first touches the new column, not a broken deploy.
#
# Deliberately a REFUSAL, not an auto-apply: a migration can drop a column, and
# the one thing worse than shipping without one is a deploy script quietly
# running a destructive statement on production because a file appeared.
#
# SKIP_MIGRATE_CHECK=1 overrides it — a gate nobody can get past in an emergency
# is a gate that gets deleted instead of used.
if [ "${SKIP_MIGRATE_CHECK:-0}" = "1" ]; then
  echo "==> migration gate SKIPPED (SKIP_MIGRATE_CHECK=1)"
elif ! pnpm --silent db:check; then
  echo "!! refusing to ship: the database is behind db/migrations (see above)." >&2
  echo "   run 'pnpm db:migrate' then 'pnpm test:db', or set SKIP_MIGRATE_CHECK=1 to override." >&2
  echo "   a pending file that isn't yours is another session's work in progress: ask it, don't" >&2
  echo "   apply it — once applied its checksum is fixed, and it can no longer be edited." >&2
  exit 1
fi

# 1. Rebuild + restart as needed (fails loud, before any commit).
scripts/redeploy.sh

# 1b. Health gate: never commit/push a build that isn't actually serving. This
# catches the case where redeploy was a NOOP (e.g. state seeded) but the running
# build is broken or missing — a non-async 'use server' export, say, that tsc
# passes but the production build rejects.
health=""
for _ in 1 2 3 4 5 6 7 8 9 10; do
  health="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 http://localhost:3000/ || true)"
  [ "$health" = "200" ] && break
  sleep 1
done
if [ "$health" != "200" ]; then
  echo "!! app is not serving 200 on localhost:3000 (got '${health:-none}') — refusing to commit a broken build" >&2
  exit 1
fi

# 2. Commit what was decided at the top — never `git add -A` (see the header).
#    The .githooks/pre-commit hook bumps the version, in that same index.
if [ "${SHIP_NO_COMMIT:-0}" = "1" ]; then
  echo "==> SHIP_NO_COMMIT=1: not committing"
elif cgit diff --cached --quiet; then
  echo "==> nothing new to commit"
else
  # The private index was built from HEAD as it was then. If someone committed
  # since (by hand — another ship would have waited for the lock), committing
  # it now would silently revert their commit.
  if [ "$PRIVATE" = 1 ] && [ "$(git rev-parse HEAD)" != "$BASE" ]; then
    echo "!! HEAD moved while shipping (a commit made outside ship.sh); not committing." >&2
    echo "   the build is deployed; run the same ship.sh command again to commit." >&2
    exit 1
  fi
  [ "$PRIVATE" = 1 ] && export GIT_INDEX_FILE="$INDEX"
  git -c user.email=mudi.adamz@gmail.com -c user.name=mudiadamz commit -m "$MSG"
  unset GIT_INDEX_FILE
  echo "==> committed as $(node -p "require('./package.json').version")"
  if [ "$PRIVATE" = 1 ]; then
    # The shared index still holds the pre-commit content of what was just
    # committed, which `git status` would show as staged changes undoing it.
    # Point those entries — and only those — at HEAD. Index only; the working
    # tree, and every other session's edits in it, are untouched.
    git diff-tree --no-commit-id --name-only -r -z HEAD | xargs -0 git reset -q HEAD --
  fi
fi

# 3. Push with exponential backoff (2s, 4s, 8s, 16s) on transient failures.
branch="$(git rev-parse --abbrev-ref HEAD)"
for delay in 0 2 4 8 16; do
  [ "$delay" -ne 0 ] && { echo "==> push retry in ${delay}s"; sleep "$delay"; }
  if git push -u origin "$branch"; then
    echo "==> pushed $branch to origin"
    exit 0
  fi
done
echo "!! push failed after retries — check credentials (gh auth / PAT / SSH key)" >&2
exit 1
