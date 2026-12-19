#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 22.04/24.04 VPS for the Travel CRM.
# Safe to re-run: every step checks before it changes anything.
#
# Run as root, from a copy of this folder on the server:
#
#   CLIENT_DOMAIN=example.com \
#   ADMIN_DOMAIN=admin.example.com \
#   API_DOMAIN=api.example.com \
#   REPO_URL=git@github.com:LushWare/<repo>.git \
#   bash setup-server.sh
#
# Optional: BRANCH (default monolith), APP_DIR (default /srv/travel-crm),
# APP_USER (default deploy), CERTBOT_EMAIL (request HTTPS certificates now;
# DNS must already point at this server), FORCE_NGINX=1 (re-render the Nginx
# site, which discards certbot's edits to it).
#
# It does NOT create any .env file and does NOT build or start anything that
# needs one: see README.md for the steps after this script.
set -euo pipefail

: "${CLIENT_DOMAIN:?set CLIENT_DOMAIN, e.g. example.com}"
: "${ADMIN_DOMAIN:?set ADMIN_DOMAIN, e.g. admin.example.com}"
: "${API_DOMAIN:?set API_DOMAIN, e.g. api.example.com}"
: "${REPO_URL:?set REPO_URL, e.g. git@github.com:LushWare/<repo>.git}"
BRANCH="${BRANCH:-monolith}"
APP_DIR="${APP_DIR:-/srv/travel-crm}"
APP_USER="${APP_USER:-deploy}"
SERVICE=travel-crm
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31mError: %s\033[0m\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run as root (sudo bash setup-server.sh)"
. /etc/os-release
[[ "${ID:-}" == "ubuntu" ]] || echo "Warning: written for Ubuntu, found ${PRETTY_NAME:-unknown}."

# ─── Packages ────────────────────────────────────────────────────────────────
log "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q ca-certificates curl git nginx certbot python3-certbot-nginx ufw gettext-base

if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]]; then
  log "Installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y -q nodejs
fi
echo "node $(node -v), npm $(npm -v)"

# ─── App user and folder ─────────────────────────────────────────────────────
if ! id -u "$APP_USER" >/dev/null 2>&1; then
  log "Creating user $APP_USER"
  adduser --disabled-password --gecos "" "$APP_USER"
fi
install -d -o "$APP_USER" -g "$APP_USER" "$APP_DIR"

# ─── Code ────────────────────────────────────────────────────────────────────
if [[ ! -d "$APP_DIR/.git" ]]; then
  KEY="/home/$APP_USER/.ssh/id_ed25519"
  if [[ "$REPO_URL" == git@* && ! -f "$KEY" ]]; then
    log "Creating an SSH deploy key for $APP_USER"
    sudo -u "$APP_USER" mkdir -p "/home/$APP_USER/.ssh"
    sudo -u "$APP_USER" chmod 700 "/home/$APP_USER/.ssh"
    sudo -u "$APP_USER" ssh-keygen -t ed25519 -N "" -C "$APP_USER@$(hostname)" -f "$KEY" >/dev/null
  fi
  if [[ "$REPO_URL" == git@* ]]; then
    sudo -u "$APP_USER" ssh-keyscan -t ed25519 github.com 2>/dev/null >> "/home/$APP_USER/.ssh/known_hosts"
  fi
  log "Cloning $REPO_URL ($BRANCH) into $APP_DIR"
  if ! sudo -u "$APP_USER" git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"; then
    if [[ -f "${KEY:-}.pub" ]]; then
      echo
      echo "Clone failed. Add this key as a read-only deploy key on the GitHub repo"
      echo "(Settings > Deploy keys), then run this script again:"
      echo
      cat "$KEY.pub"
    fi
    exit 1
  fi
else
  echo "$APP_DIR already holds a checkout; leaving it as it is."
fi

# ─── systemd ─────────────────────────────────────────────────────────────────
log "Installing the $SERVICE systemd unit"
sed -e "s#@APP_DIR@#$APP_DIR#g" -e "s#@APP_USER@#$APP_USER#g" \
  "$HERE/travel-crm.service" > "/etc/systemd/system/$SERVICE.service"
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null
echo "Enabled; it starts once Server/.env exists and deploy.sh has run."

# Let the app user restart and inspect its own service (deploy.sh needs this),
# and nothing else.
SUDOERS="/etc/sudoers.d/$SERVICE"
cat > "$SUDOERS.tmp" <<EOF
$APP_USER ALL=(root) NOPASSWD: /usr/bin/systemctl restart $SERVICE, /usr/bin/systemctl status $SERVICE, /usr/bin/systemctl is-active $SERVICE, /usr/bin/journalctl -u $SERVICE *
EOF
chmod 440 "$SUDOERS.tmp"
visudo -cf "$SUDOERS.tmp" >/dev/null || die "generated sudoers file is invalid"
mv "$SUDOERS.tmp" "$SUDOERS"

# ─── Nginx ───────────────────────────────────────────────────────────────────
SITE=/etc/nginx/sites-available/$SERVICE
if [[ ! -f "$SITE" || "${FORCE_NGINX:-0}" == "1" ]]; then
  log "Writing the Nginx site"
  export CLIENT_DOMAIN ADMIN_DOMAIN API_DOMAIN APP_DIR
  envsubst '${CLIENT_DOMAIN} ${ADMIN_DOMAIN} ${API_DOMAIN} ${APP_DIR}' \
    < "$HERE/nginx/travel-crm.conf.template" > "$SITE"
else
  echo "$SITE exists (it may hold certbot's HTTPS edits); leaving it. FORCE_NGINX=1 rewrites it."
fi
ln -sf "$SITE" "/etc/nginx/sites-enabled/$SERVICE"
rm -f /etc/nginx/sites-enabled/default
# Nginx needs to read the built frontends under the app user's folder.
chmod o+x "$APP_DIR" "$APP_DIR/Client" "$APP_DIR/Management" 2>/dev/null || true
nginx -t
systemctl reload nginx

# ─── Firewall ────────────────────────────────────────────────────────────────
log "Opening SSH, HTTP and HTTPS only"
ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw --force enable >/dev/null
ufw status | sed 's/^/  /'

# ─── HTTPS ───────────────────────────────────────────────────────────────────
if [[ -n "${CERTBOT_EMAIL:-}" ]]; then
  log "Requesting certificates"
  certbot --nginx --non-interactive --agree-tos --redirect -m "$CERTBOT_EMAIL" \
    -d "$CLIENT_DOMAIN" -d "www.$CLIENT_DOMAIN" -d "$ADMIN_DOMAIN" -d "$API_DOMAIN"
else
  echo
  echo "Skipped HTTPS. Once DNS points here, run:"
  echo "  certbot --nginx --redirect -d $CLIENT_DOMAIN -d www.$CLIENT_DOMAIN -d $ADMIN_DOMAIN -d $API_DOMAIN"
fi

log "Server ready. Next, as $APP_USER (see README.md):"
cat <<EOF
  1. cd $APP_DIR/Server && cp .env.example .env && chmod 600 .env   # fill it in
  2. Create Client/.env.production and Management/.env.production with
     VITE_API_URL=https://$API_DOMAIN/api/v1
  3. $APP_DIR/deploy/vps/deploy.sh --no-pull
EOF
