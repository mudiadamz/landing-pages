#!/usr/bin/env bash
# Deploy one commit on the production server (docs/plans/linux-server-deploy.md).
#
#   scripts/deploy.sh <sha>                      deploy the image CI built for <sha>
#   scripts/deploy.sh <sha> --apply-migrations   apply pending migrations first — the
#                                                deliberate step; review them before
#   scripts/deploy.sh --rollback                 back to the previously deployed commit
#   scripts/deploy.sh --status                   what is deployed, and the history
#
# Normally CI calls this over SSH after the tests pass on main
# (.github/workflows/test.yml → deploy). It runs in the server's checkout — a
# plain clone of the public repo, /srv/landing_pages — and does:
#
#   1. git checkout <sha>: docker-compose.yml, Caddyfile and scripts at the SAME
#      commit as the image, so config and code never come from different commits
#   2. pull ghcr.io/mudiadamz/landing-pages:<sha> (CI built it; the server never
#      builds)
#   3. migration gate: REFUSE if any migration is pending, leaving the running
#      version serving. Applying is never automatic — a migration can drop a
#      column — so it needs --apply-migrations, i.e. a person who looked.
#   4. start the new app and wait for its health check
#   5. health check failed → put the previous commit + image back, exit 1
#   6. record it (.deploy/current, .deploy/history) and tag the image `:current`,
#      so a hand-typed `docker compose …` uses what is deployed; keep the last 5
#      images for rollback, delete older ones
#
# Env: IMAGE_REPO (default ghcr.io/mudiadamz/landing-pages), DEPLOY_NO_PULL=1
# (use a local image: trying the stack on a dev machine), DEPLOY_SERVICES
# (default "app caddy").
set -euo pipefail

# Everything runs from inside main(): step 1 replaces this very file, and bash
# reads a script as it goes — a function is parsed whole before it runs.
main() {
  cd "$(dirname "${BASH_SOURCE[0]}")/.."
  local repo="${IMAGE_REPO:-ghcr.io/mudiadamz/landing-pages}"
  local services="${DEPLOY_SERVICES:-app caddy}"
  local state=.deploy
  mkdir -p "$state"
  touch "$state/history"
  [ -f .env.production ] || die "no .env.production here (see docs/runbooks/linux-server.md)"
  compose() { docker compose --env-file .env.production "$@"; }

  local sha="" apply=0 mode=deploy
  for a in "$@"; do
    case "$a" in
      --apply-migrations) apply=1 ;;
      --rollback) mode=rollback ;;
      --status) mode=status ;;
      -*) die "unknown flag: $a" ;;
      *) sha="$a" ;;
    esac
  done

  local current
  current="$(cat "$state/current" 2>/dev/null || true)"
  if [ "$mode" = status ]; then
    echo "deployed: ${current:-nothing yet}"
    echo "history (newest last):"; tail -n 10 "$state/history" | sed 's/^/  /'
    return 0
  fi
  if [ "$mode" = rollback ]; then
    # The newest history entry that isn't what is running now.
    sha="$(awk '{print $2}' "$state/history" | grep -vx "${current:-none}" | tail -n 1 || true)"
    [ -n "$sha" ] || die "nothing to roll back to"
    echo "==> rolling back to $sha"
  fi
  [ -n "$sha" ] || die 'usage: scripts/deploy.sh <sha> [--apply-migrations] | --rollback | --status'

  # One deploy at a time (CI also serialises; this covers a person at the same moment).
  if command -v flock >/dev/null 2>&1; then
    exec 9>"$state/lock"
    flock -w 600 9 || die "another deploy has held the lock for 10 minutes"
  fi

  # 1. Config at the image's commit.
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    die "the server checkout has local edits — it must be a pristine clone:
$(git status --short --untracked-files=no)"
  fi
  git fetch -q origin
  sha="$(git rev-parse --verify --quiet "$sha^{commit}")" || die "unknown commit: $sha (pushed?)"
  local prev_ref
  prev_ref="$(git rev-parse HEAD)"
  git checkout -q --detach "$sha"
  # Any failure from here until the new app is up puts the checkout back.
  trap 'git checkout -q --detach "$prev_ref"' ERR

  local image="$repo:$sha"
  export APP_IMAGE="$image"
  echo "==> deploying $(git log -1 --format='%h %s' "$sha")"

  # 2. The image.
  if [ "${DEPLOY_NO_PULL:-0}" != 1 ]; then
    compose pull -q app || fail_back "could not pull $image — did CI build it?"
  fi
  docker image inspect "$image" >/dev/null 2>&1 || fail_back "image $image is not here"

  # 3. Migration gate. db first: the gate needs it, and it must not restart.
  compose up -d --wait db
  if [ "$apply" = 1 ]; then
    echo "==> applying pending migrations (--apply-migrations)"
    compose run --rm -T migrate node scripts/migrate.mjs || fail_back "a migration failed (see above); nothing else changed"
  fi
  if ! compose run --rm -T migrate; then
    fail_back "refused: migrations are pending (see above). The running version keeps serving.
   Review them, then:  scripts/deploy.sh $sha --apply-migrations"
  fi

  # 4. The new app, and its health check.
  trap - ERR
  # shellcheck disable=SC2086 # word-splitting the service list is the point
  if ! compose up -d --no-deps --wait --wait-timeout 180 $services; then
    echo "!! $sha did not come up healthy" >&2
    compose logs --tail 40 app >&2 || true
    # 5. Put the previous version back.
    if [ -n "$current" ] && [ "$current" != "$sha" ]; then
      echo "==> restoring $current" >&2
      git checkout -q --detach "$current"
      APP_IMAGE="$repo:$current" compose up -d --no-deps --wait --wait-timeout 180 $services \
        || echo "!! the previous version did not come back healthy either — look now" >&2
    else
      git checkout -q --detach "$prev_ref"
    fi
    exit 1
  fi

  # 6. Record, tag, prune.
  echo "$sha" > "$state/current"
  echo "$(date -u +%FT%TZ) $sha" >> "$state/history"
  docker tag "$image" "$repo:current"
  local keep tag
  keep="$(awk '{print $2}' "$state/history" | tail -n 5)"
  docker image ls "$repo" --format '{{.Tag}}' | while read -r tag; do
    [ "$tag" = current ] && continue
    printf '%s\n' "$keep" | grep -qx "$tag" && continue
    docker image rm -f "$repo:$tag" >/dev/null 2>&1 || true
  done
  docker image prune -f >/dev/null 2>&1 || true
  echo "==> live: $(git log -1 --format='%h %s')"
}

die() { echo "!! $*" >&2; exit 1; }
# Before the new app starts: put the checkout back, the running app was never touched.
fail_back() {
  trap - ERR
  git checkout -q --detach "$prev_ref" 2>/dev/null || true
  die "$*"
}

main "$@"
