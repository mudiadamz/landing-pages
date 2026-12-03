#!/usr/bin/env bash
# Commit your work, push it to main, and deploy it to production:
#
#   scripts/ship.sh "commit message" <path>...
#
#   1. Commit exactly the paths named — new, changed and deleted files under
#      them — as Adam, and nothing else. Several sessions can share this
#      checkout; `--only` keeps their edits out of this commit, staged or not.
#      A named file is committed WHOLE, so a file that also holds a peer's
#      edits needs agreeing on first (CLAUDE.md → "Beberapa sesi sekaligus").
#   2. Push, retrying network failures.
#   3. Deploy THAT COMMIT to Vercel production (admuiux.com) — every time, since
#      2026-12-03 (Adam: "always vercel prod and push each done").
#
# Step 3 deploys a clean export of HEAD (`git archive`), not this folder:
# `vercel --prod` uploads whatever directory it is given, and this one may hold
# another session's unfinished edits. Deploying the export means production is
# always exactly what is on GitHub. Vercel's Git integration is not connected,
# so without this step a push deploys nothing.
#
# SHIP_NO_DEPLOY=1 skips step 3 (commit + push only).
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
  [ "$waited" -lt 900 ] || { echo "!! another ship (pid ${owner:-?}) held the lock for 15 min (deploys take minutes); giving up" >&2; exit 1; }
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
pushed=0
for delay in 0 2 5 10; do
  [ "$delay" = 0 ] || { echo "==> push failed; retrying in ${delay}s"; sleep "$delay"; }
  if git push -q origin main; then
    echo "==> pushed to main"
    pushed=1
    break
  fi
done
if [ "$pushed" != 1 ]; then
  echo "!! push failed. If it was rejected, another machine pushed first:" >&2
  echo "   git pull --ff-only, then: git push origin main — and deploy with SHIP_NO_DEPLOY unset" >&2
  exit 1
fi

# 3. Deploy exactly the pushed commit.
if [ "${SHIP_NO_DEPLOY:-0}" = 1 ]; then
  echo "==> SHIP_NO_DEPLOY=1: not deployed"
  exit 0
fi
if [ ! -f .vercel/project.json ]; then
  echo "!! not linked to Vercel here (.vercel/project.json missing) — run once: vercel link --project landing_pages --scope adm-uiux" >&2
  exit 1
fi
command -v vercel >/dev/null 2>&1 || { echo "!! vercel CLI not installed (npm i -g vercel)" >&2; exit 1; }
export_dir="$(mktemp -d)"
trap 'rm -rf "$LOCK" "$export_dir"' EXIT
git archive HEAD | tar -x -C "$export_dir"
cp -R .vercel "$export_dir/.vercel"
echo "==> deploying $(git rev-parse --short HEAD) to production (a few minutes)…"
log="$export_dir.log"
if vercel --prod --yes --cwd "$export_dir" > "$log" 2>&1; then
  grep -E 'Aliased|Production' "$log" | tail -2 | sed -E 's/\x1b\[[0-9;?]*[a-zA-Z]//g; s/^/     /'
  echo "==> live"
  rm -f "$log"
else
  echo "!! deploy failed — the commit is pushed; production still runs the previous deployment." >&2
  tail -25 "$log" >&2
  echo "   full log: $log" >&2
  exit 1
fi
