#!/usr/bin/env bash
# Ship your work, from any machine:
#
#   scripts/ship.sh "commit message" <path>...
#
#   1. Deploy — only on the machine that serves production (the one with the
#      landing-pages systemd service): scripts/redeploy.sh runs the migration
#      gate, rebuilds/restarts as needed, and health-checks. It runs FIRST, so a
#      broken build is never committed or pushed. Anywhere else (the Mac) this
#      step is skipped; the server picks the push up with
#      `scripts/redeploy.sh --pull`.
#   2. Commit exactly the paths named — new, changed and deleted files under
#      them — as Adam, and nothing else. Several sessions share this checkout;
#      `--only` keeps their edits out of this commit, staged or not. A named
#      file is committed WHOLE, so a file that also holds a peer's edits needs
#      agreeing on first (CLAUDE.md → "Beberapa sesi sekaligus").
#   3. Push, retrying network failures.
#
# The author comes from this repo's own git config, set once per machine:
#   git config user.name mudiadamz && git config user.email <Adam's email>
# It is deliberately not written in this file: a privacy hook in some sessions
# blocks any shell command naming a file that contains the address, which would
# make this script impossible to run.
#
# SHIP_NO_DEPLOY=1 skips step 1 on the server too (commit + push only).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

msg="${1:-}"
[ "$#" -gt 0 ] && shift
if [ -z "$msg" ] || [ "$#" -eq 0 ]; then
  echo 'usage: scripts/ship.sh "commit message" <path>...' >&2
  echo '  name your files: other sessions may have unfinished edits in this checkout.' >&2
  exit 2
fi
if [ "$(git config --local user.name || true)" != mudiadamz ] || [ -z "$(git config --local user.email || true)" ]; then
  echo "!! commits here must be authored by Adam. Set it once on this machine:" >&2
  echo "   git config user.name mudiadamz && git config user.email <Adam's email>" >&2
  exit 1
fi
if [ -z "$(git status --porcelain -- "$@")" ]; then
  echo "!! nothing changed under: $*" >&2
  exit 1
fi

# One ship at a time: a second waits instead of running a second build into the
# same .next or racing for .git/index.lock. mkdir, because macOS has no flock;
# a lock whose owner is gone (a killed ship) is taken over.
LOCK="$(git rev-parse --git-path ship.lock)"
waited=0
until mkdir "$LOCK" 2>/dev/null; do
  owner="$(cat "$LOCK/pid" 2>/dev/null || true)"
  if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then
    rm -rf "$LOCK"; continue
  fi
  [ "$waited" -lt 900 ] || { echo "!! another ship (pid ${owner:-?}) held the lock for 15 min; giving up" >&2; exit 1; }
  [ $((waited % 30)) -eq 0 ] && echo "==> another ship is running (pid ${owner:-?}); waiting"
  sleep 2; waited=$((waited + 2))
done
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT

# 1. Deploy, where production runs.
if [ "${SHIP_NO_DEPLOY:-0}" != 1 ] && systemctl cat landing-pages >/dev/null 2>&1; then
  # The build is the working tree, so it holds other sessions' unfinished edits
  # too. Say so, so what is serving and what is committed never differ silently.
  others="$(comm -23 <(git status --short | sort) <(git status --short -- "$@" | sort))"
  if [ -n "$others" ]; then
    echo "==> in the build but NOT in this commit:"
    printf '%s\n' "$others" | sed 's/^/     /'
  fi
  scripts/redeploy.sh
else
  echo "==> no landing-pages service here: commit + push only (server: scripts/redeploy.sh --pull)"
fi

# 2. Commit the named paths.
git add -A -- "$@"
git commit -q --only -m "$msg" -- "$@"
git log -1 --format='==> committed %h %s'

# 3. Push.
for delay in 0 2 5 10; do
  [ "$delay" = 0 ] || { echo "==> push failed; retrying in ${delay}s"; sleep "$delay"; }
  if git push -q origin HEAD; then
    echo "==> pushed"
    exit 0
  fi
done
echo "!! push failed. If it was rejected, another machine pushed first:" >&2
echo "   git pull --ff-only, then: git push origin HEAD" >&2
exit 1
