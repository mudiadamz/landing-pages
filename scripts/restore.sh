#!/usr/bin/env bash
# Restore a backup into this server's stack: disaster recovery, or moving to a
# new server (docs/runbooks/linux-server.md).
#
#   scripts/restore.sh <db-….dump> [<storage-….tgz>]
#
# Input is what scripts/backup.sh writes — `pg_dump -Fc` of database lp, and a
# tar of /srv/storage — or the same two commands run on the old WSL box.
#
# Refuses when database lp already has tables: restoring over live data is never
# what anyone meant. Run it on a fresh stack, then scripts/deploy.sh as usual.
#
# A dump holds the DATABASE, not the server: roles and role memberships are not
# in it. So first this creates the four roles AND the membership `app` needs for
# `set local role` — the same statements as the baseline migration, keep them
# in step. Skip the membership and the restore "succeeds", every row count
# matches, and every request that touches the database fails.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

die() { echo "!! $*" >&2; exit 1; }
DUMP="${1:-}"
TGZ="${2:-}"
[ -f "$DUMP" ] || die "usage: scripts/restore.sh <db-….dump> [<storage-….tgz>]"
[ -z "$TGZ" ] || [ -f "$TGZ" ] || die "no such file: $TGZ"
[ -f .env.production ] || die "no .env.production here"
compose() { docker compose --env-file .env.production "$@"; }

compose up -d --wait db
psql_lp() { compose exec -T db psql -U postgres -d lp -v ON_ERROR_STOP=1 -qtA "$@"; }

tables="$(psql_lp -c "select count(*) from pg_tables where schemaname not in ('pg_catalog', 'information_schema')")"
[ "$tables" = 0 ] || die "database lp already has $tables tables — refusing to restore over it."

echo "==> roles (cluster-level, not in any dump)"
psql_lp <<'SQL'
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'app') then create role app nologin; end if;
end $$;
grant anon, authenticated, service_role to app with inherit false, set true;
SQL

echo "==> database (one transaction: all of it or none of it)"
start=$(date +%s)
compose exec -T db pg_restore -U postgres -d lp --exit-on-error --single-transaction < "$DUMP"
echo "    restored in $(( $(date +%s) - start ))s"

if [ -n "$TGZ" ]; then
  echo "==> uploaded files"
  # Into the compose volume the app mounts, owned by the image's nextjs user
  # (uid/gid 1001, Dockerfile). Created with compose's labels so `up` adopts it.
  project="$(compose config | sed -n 's/^name: //p' | head -n 1)"
  vol="${project}_storage"
  docker volume inspect "$vol" >/dev/null 2>&1 || docker volume create \
    --label "com.docker.compose.project=$project" --label com.docker.compose.volume=storage "$vol" >/dev/null
  docker run --rm -i -v "$vol:/srv/storage" alpine:3 \
    sh -c 'tar -xzf - -C /srv/storage && chown -R 1001:1001 /srv/storage && echo "    $(find /srv/storage -type f | wc -l) files"' < "$TGZ"
fi

echo "==> compare these with the source before going live:"
psql_lp <<'SQL'
select '    ' || rpad(t, 22) || n from (
  select 'auth.users' t, count(*) n from auth.users
  union all select 'lp_sites', count(*) from lp_sites
  union all select 'lp_landing_pages', count(*) from lp_landing_pages
  union all select 'lp_purchases', count(*) from lp_purchases
  union all select 'migrations.applied', count(*) from migrations.applied
) x;
SQL
echo "==> restored. Next: scripts/deploy.sh <sha>"
