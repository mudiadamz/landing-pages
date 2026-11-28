#!/usr/bin/env bash
# One-time setup of a fresh Linux server for production
# (docs/plans/linux-server-deploy.md, docs/runbooks/linux-server.md).
# Ubuntu 22.04+/Debian 12+, as root:
#
#   curl -fsSLO https://raw.githubusercontent.com/mudiadamz/landing-pages/main/scripts/server-setup.sh
#   less server-setup.sh          # read what you run as root
#   sudo DEPLOY_PUBKEY="ssh-ed25519 AAAA… ci-deploy" bash server-setup.sh
#
# Idempotent — re-running fixes what is missing and changes nothing else. It:
#   1. installs Docker Engine + the compose plugin from Docker's own apt repo
#   2. creates user `deploy` (docker group, no sudo) with DEPLOY_PUBKEY as its
#      only SSH key: what CI logs in as. The docker group is root-equivalent on
#      this host; that is what deploying containers means, so the key is a
#      production secret — it lives only in the repo's GitHub secrets.
#   3. clones the public repo to /srv/landing_pages (scripts/deploy.sh checks out
#      each deployed commit there) and makes /srv/backups
#   4. opens 22, 80, 443 (tcp + udp for HTTP/3) in ufw, if ufw is installed
#   5. installs the nightly backup (scripts/backup.sh) in deploy's crontab
# and then prints what is left: .env.production, GitHub settings, DNS.
set -euo pipefail

[ "$(id -u)" = 0 ] || { echo "!! run as root (sudo)" >&2; exit 1; }
REPO_URL="${REPO_URL:-https://github.com/mudiadamz/landing-pages.git}"
APP_DIR="${APP_DIR:-/srv/landing_pages}"
DEPLOY_USER="${DEPLOY_USER:-deploy}"

# 1. Docker
if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "==> installing Docker"
  . /etc/os-release
  apt-get update -q
  apt-get install -y -q ca-certificates curl git
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$ID ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
fi
for pkg in git cron; do
  command -v "${pkg/cron/crontab}" >/dev/null 2>&1 || { apt-get update -q && apt-get install -y -q "$pkg"; }
done
getent group docker >/dev/null || groupadd docker

# 2. The user CI deploys as
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  echo "==> creating user $DEPLOY_USER"
  useradd --create-home --shell /bin/bash "$DEPLOY_USER"
fi
usermod -aG docker "$DEPLOY_USER"
home="$(getent passwd "$DEPLOY_USER" | cut -d: -f6)"
if [ -n "${DEPLOY_PUBKEY:-}" ]; then
  install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$home/.ssh"
  touch "$home/.ssh/authorized_keys"
  grep -qxF "$DEPLOY_PUBKEY" "$home/.ssh/authorized_keys" || echo "$DEPLOY_PUBKEY" >> "$home/.ssh/authorized_keys"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$home/.ssh/authorized_keys"
  chmod 600 "$home/.ssh/authorized_keys"
else
  echo "!! DEPLOY_PUBKEY not given — CI cannot log in until its public key is in $home/.ssh/authorized_keys"
fi

# 3. The checkout and the backup folder
if [ ! -d "$APP_DIR/.git" ]; then
  echo "==> cloning into $APP_DIR"
  # The folder itself, owned by deploy — not its parent: /srv stays root's.
  install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR"
  sudo -u "$DEPLOY_USER" git clone -q "$REPO_URL" "$APP_DIR"
fi
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" /srv/backups

# 4. Firewall
if command -v ufw >/dev/null 2>&1; then
  ufw allow OpenSSH >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw allow 443/udp >/dev/null
  ufw --force enable >/dev/null
  echo "==> ufw: 22, 80, 443 open"
fi

# 5. Nightly backup
line="15 3 * * * cd $APP_DIR && scripts/backup.sh /srv/backups >> /srv/backups/backup.log 2>&1"
( crontab -u "$DEPLOY_USER" -l 2>/dev/null | grep -vF 'scripts/backup.sh' || true; echo "$line" ) | crontab -u "$DEPLOY_USER" -

cat <<EOF

==> server ready. Left to do (docs/runbooks/linux-server.md):
  1. $APP_DIR/.env.production — from .env.example, plus POSTGRES_PASSWORD,
     APP_DB_PASSWORD (openssl rand -hex 32 each) and ACME_EMAIL.
     chown $DEPLOY_USER and chmod 600 it.
  2. GitHub → Settings → Secrets and variables → Actions:
       secrets   DEPLOY_HOST, DEPLOY_USER=$DEPLOY_USER, DEPLOY_SSH_KEY,
                 DEPLOY_KNOWN_HOSTS (ssh-keyscan -t ed25519 <this host>)
       variables NEXT_PUBLIC_* (build-time), then DEPLOY_ENABLED=true
  3. Data from the old server: scripts/restore.sh (runbook, step C).
  4. DNS → this server's IP.
EOF
