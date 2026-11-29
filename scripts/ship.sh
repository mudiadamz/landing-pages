#!/usr/bin/env bash
# Commit your work and push it to main:
#
#   scripts/ship.sh "commit message" <path>...
#
#   1. Commit exactly the paths named — new, changed and deleted files under
#      them — as Adam, and nothing else. Several sessions can share this
#      checkout; `--only` keeps their edits out of this commit, staged or not.
#      A named file is committed WHOLE, so a file that also holds a peer's
#      edits needs agreeing on first (CLAUDE.md → "Beberapa sesi sekaligus").
#   2. Push, retrying network failures.
#
# Deploying is separate (`vercel --prod`, CLAUDE.md → "Branch, produksi,
# deploy"): Vercel's Git integration is not connected, so a push deploys nothing.
#
# The author comes from this repo's own git config, set once per machine:
#   git config user.name mudiadamz && git config user.email <Adam's email>
# It is deliberately not written in this file: a privacy hook in some sessions
# blocks any shell command naming a file that contains the address.
#
# Same script as on branch v2 (tested there: 35 scenarios), minus its
# self-hosted deploy step.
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
branch="$(git rev-parse --abbrev-ref HEAD)"
if [ "$branch" != main ]; then
  echo "!! this checkout is on '$branch', not main — main is the working branch (v2 is parked)." >&2
  exit 1
fi
if [ -z "$(git status --porcelain -- "$@")" ]; then
  echo "!! nothing changed under: $*" >&2
  exit 1
fi

# One ship at a time, instead of racing for .git/index.lock. mkdir, because
# macOS has no flock; a lock whose owner is gone (a killed ship) is taken over.
LOCK="$(git rev-parse --git-path ship.lock)"
waited=0
until mkdir "$LOCK" 2>/dev/null; do
  owner="$(cat "$LOCK/pid" 2>/dev/null || true)"
  if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then
    rm -rf "$LOCK"; continue
  fi
  [ "$waited" -lt 300 ] || { echo "!! another ship (pid ${owner:-?}) held the lock for 5 min; giving up" >&2; exit 1; }
  [ $((waited % 30)) -eq 0 ] && echo "==> another ship is running (pid ${owner:-?}); waiting"
  sleep 2; waited=$((waited + 2))
done
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT

# 1. Commit the named paths.
git add -A -- "$@"
git commit -q --only -m "$msg" -- "$@"
git log -1 --format='==> committed %h %s'

# 2. Push.
for delay in 0 2 5 10; do
  [ "$delay" = 0 ] || { echo "==> push failed; retrying in ${delay}s"; sleep "$delay"; }
  if git push -q origin main; then
    echo "==> pushed to main (not deployed — run: vercel --prod)"
    exit 0
  fi
done
echo "!! push failed. If it was rejected, another machine pushed first:" >&2
echo "   git pull --ff-only, then: git push origin main" >&2
exit 1
