#!/usr/bin/env bash
# Deploy the checked-out branch: pull, build both frontends, update the
# monolith, restart it, check it answers, and only then publish the new
# frontends. Run as the app user (not root):
#
#   /srv/travel-crm/deploy/vps/deploy.sh             pull, then deploy
#   /srv/travel-crm/deploy/vps/deploy.sh --no-pull   deploy what is checked out
#
# It never touches the database. Apply pending migrations before deploying a
# change that needs them: `node Services/migrate-all.mjs`, from wherever you
# run migrations today.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SERVICE="${SERVICE:-travel-crm}"
API="${API_URL:-http://127.0.0.1:${PORT:-3000}}"
PULL=1
for arg in "$@"; do
  case "$arg" in
    --no-pull) PULL=0 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

log() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31mError: %s\033[0m\n' "$*" >&2; exit 1; }

[[ $EUID -ne 0 ]] || die "run as the app user, not root"
cd "$APP_DIR"

# ─── Preflight ───────────────────────────────────────────────────────────────
[[ -f Server/.env ]] || die "Server/.env is missing. Copy Server/.env.example and fill it in."
for app in Client Management; do
  file="$app/.env.production"
  [[ -f "$file" ]] || die "$file is missing. It must set VITE_API_URL=https://<api domain>/api/v1."
  # Management falls back to the production API when VITE_API_URL is unset, so
  # a missing value would silently point this build at production.
  grep -Eq '^VITE_API_URL=.+' "$file" || die "$file does not set VITE_API_URL."
done

# ─── Code ────────────────────────────────────────────────────────────────────
PREVIOUS="$(git rev-parse --short HEAD)"
if [[ $PULL -eq 1 ]]; then
  log "Pulling $(git rev-parse --abbrev-ref HEAD)"
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || die "tracked files have local changes; commit or discard them first"
  git pull --ff-only
fi
CURRENT="$(git rev-parse --short HEAD)"
echo "Deploying $CURRENT (was $PREVIOUS)"

# The monolith runs Server/modules, a generated copy of Services/. Refuse to
# deploy a copy that is behind the services it was generated from.
log "Checking Server/modules is in sync with Services/"
(cd Server && node scripts/sync-from-services.mjs --check)

# ─── Frontends: build next to the live ones, publish after the API is healthy ─
build_frontend() {
  local app="$1"
  log "Building $app"
  (
    cd "$app"
    npm ci --no-audit --no-fund
    npx vite build --mode production --outDir dist-next --emptyOutDir
  )
}
# Client imports from ../Management/src, so Management's packages must be
# installed before the Client builds.
build_frontend Management
build_frontend Client

# ─── Server ──────────────────────────────────────────────────────────────────
log "Installing Server dependencies and generating Prisma clients"
(
  cd Server
  npm ci --no-audit --no-fund
  npm run -s db:generate
)

log "Restarting $SERVICE"
sudo /usr/bin/systemctl restart "$SERVICE"

# /health only proves the gateway is up. The two public reads go through the
# gateway to package-service and career-service and hit the database, so they
# also prove the services behind it started.
log "Waiting for the API"
healthy=0
for _ in $(seq 1 45); do
  if curl -fsS -o /dev/null "$API/health" \
    && curl -fsS -o /dev/null "$API/api/v1/packages?limit=1" \
    && curl -fsS -o /dev/null "$API/api/v1/vacancies"; then
    healthy=1
    break
  fi
  sleep 2
done

if [[ $healthy -ne 1 ]]; then
  echo
  sudo /usr/bin/journalctl -u "$SERVICE" -n 60 --no-pager || true
  echo
  echo "The API did not become healthy. The previous frontends are still live."
  echo "To roll back the API:  git checkout $PREVIOUS && $0 --no-pull"
  # Leave the new builds out of the way so the next deploy starts clean.
  rm -rf Client/dist-next Management/dist-next
  exit 1
fi
echo "API healthy."

# ─── Publish the frontends ───────────────────────────────────────────────────
publish() {
  local app="$1"
  # Two renames, so Nginx never serves a half-written folder.
  rm -rf "$app/dist-prev"
  [[ -d "$app/dist" ]] && mv "$app/dist" "$app/dist-prev"
  mv "$app/dist-next" "$app/dist"
  rm -rf "$app/dist-prev"
}
log "Publishing the frontends"
publish Management
publish Client

log "Deployed $CURRENT"
