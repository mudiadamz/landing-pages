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
#   3. Deploy THAT COMMIT to production — every time, since 2026-12-03 (Adam:
#      "always vercel prod and push each done"). Production is Vercel: it went
#      to Cloudflare Workers on 2026-12-18 and back to Vercel the same day
#      (Adam: "move back to vercel"):
#        - Vercel: `vercel --prod` (project landing_pages, team adm-uiux).
#        - Cloudflare Workers: only with SHIP_CF=1, to the Worker in
#          wrangler.jsonc, which no longer has routes (workers.dev only).
#
# Step 3 deploys a clean export of HEAD (`git archive`), not this folder: this
# one may hold another session's unfinished edits, and both `vercel --prod` and
# the Worker build take whatever directory they are given. Deploying the export
# means production is always exactly what is on GitHub. Neither platform's Git
# integration is connected, so without this step a push deploys nothing.
#
# Vercel keeps its own env (`vercel env`). The Worker build needs
# .env.production (gitignored — the repo is public): the NEXT_PUBLIC_* values it
# inlines; the Worker's secrets live on it (`wrangler secret`).
#
# SHIP_NO_DEPLOY=1 skips step 3 (commit + push only); SHIP_CF=1 also deploys
# to the Cloudflare Worker; SHIP_VERCEL=0 skips Vercel.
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

# Vercel is production; the Worker only on request (see step 3 in the header).
VERCEL_TOO="${SHIP_VERCEL:-1}"
CF_TOO="${SHIP_CF:-0}"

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
pushed_fail() {
  echo "!! $1 deploy failed — the commit is pushed; $1 still runs the previous deployment." >&2
  tail -25 "$2" >&2
  echo "   full log: $2" >&2
}

# Check everything before building anything.
if [ "$VERCEL_TOO" != 1 ] && [ "$CF_TOO" != 1 ]; then
  echo "==> SHIP_VERCEL=0 and SHIP_CF unset: nothing to deploy"
  exit 0
fi
if [ "$CF_TOO" = 1 ]; then
  if [ ! -f .env.production ]; then
    echo "!! .env.production missing: the NEXT_PUBLIC_* values the Worker build inlines." >&2
    echo "   Copy it from the machine that last shipped (it is gitignored), or rebuild it from .env.example." >&2
    exit 1
  fi
  # Whatever is in that file ends up in the bundle every visitor downloads.
  if grep -E '^[[:space:]]*[A-Za-z_][A-Za-z0-9_]*[[:space:]]*=' .env.production | grep -v -E '^[[:space:]]*NEXT_PUBLIC_' | grep -q .; then
    echo "!! .env.production holds a key that is not NEXT_PUBLIC_* — it would ship to every browser." >&2
    echo "   Secrets go to the Worker: pnpm exec wrangler secret put <NAME>" >&2
    exit 1
  fi
fi
if [ "$VERCEL_TOO" = 1 ]; then
  if [ ! -f .vercel/project.json ]; then
    echo "!! not linked to Vercel here (.vercel/project.json missing) — run once: vercel link --project landing_pages --scope adm-uiux" >&2
    exit 1
  fi
  command -v vercel >/dev/null 2>&1 || { echo "!! vercel CLI not installed (npm i -g vercel)" >&2; exit 1; }
fi

export_dir="$(mktemp -d)"
trap 'rm -rf "$LOCK" "$export_dir"' EXIT
git archive HEAD | tar -x -C "$export_dir"
sha="$(git rev-parse --short HEAD)"
failed=0

# 3a. Vercel — first, and before the Worker build adds node_modules and
# .env.production to the export: vercel uploads the directory as it finds it.
if [ "$VERCEL_TOO" = 1 ]; then
  cp -R .vercel "$export_dir/.vercel"
  echo "==> deploying $sha to Vercel production (a few minutes)…"
  vlog="$export_dir.vercel.log"
  if vercel --prod --yes --cwd "$export_dir" > "$vlog" 2>&1; then
    grep -E 'Aliased|Production|ready\.' "$vlog" | tail -2 | sed -E 's/\x1b\[[0-9;?]*[a-zA-Z]//g; s/^/     /'
    echo "==> live on Vercel"
    rm -f "$vlog"
  else
    pushed_fail Vercel "$vlog"
    failed=1
  fi
  rm -rf "$export_dir/.vercel"
fi

# 3b. Cloudflare Workers, only with SHIP_CF=1. `cf:deploy` also seeds the R2
# cache for this build (open-next.config.ts) before uploading the Worker.
if [ "$CF_TOO" = 1 ]; then
  cp .env.production "$export_dir/.env.production"
  echo "==> building $sha for Cloudflare Workers and deploying (a few minutes)…"
  clog="$export_dir.cloudflare.log"
  if (
    cd "$export_dir" &&
      pnpm install --frozen-lockfile --prefer-offline &&
      pnpm cf:build &&
      pnpm cf:deploy
  ) > "$clog" 2>&1; then
    grep -E 'https://|Current Version ID' "$clog" | tail -3 | sed -E 's/\x1b\[[0-9;?]*[a-zA-Z]//g; s/^ */     /'
    echo "==> live on Cloudflare Workers (workers.dev)"
    rm -f "$clog"
  else
    pushed_fail "Cloudflare Workers" "$clog"
    failed=1
  fi
fi

exit "$failed"
