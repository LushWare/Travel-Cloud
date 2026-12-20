# Deploying to a VPS

Runs the Client, Management and the monolith (`Server/`) on one Ubuntu
server. The database stays on Supabase and is never touched by these scripts.

```
                      ┌─────────────────── VPS ────────────────────┐
example.com ─────┐    │                                             │
admin.example.com├──→ │ Nginx :443 ─┬─ Client/dist      (static)    │
api.example.com ─┘    │  (TLS)      ├─ Management/dist  (static)    │
                      │             └─ proxy → 127.0.0.1:3000        │
                      │                 travel-crm.service (systemd) │──→ Supabase
                      │                 gateway + 13 modules         │
                      └─────────────────────────────────────────────┘
```

Only ports 22, 80 and 443 are open. The gateway listens on `127.0.0.1:3000`
and the modules on `127.0.0.1:4101–4113`.

Keep all three apps under one registrable domain (`example.com`,
`admin.example.com`, `api.example.com`). The auth cookie is
`SameSite=Strict`, which only works when they share one.

| File | What it is |
|---|---|
| `setup-server.sh` | One-time server setup, run as root. Safe to re-run. |
| `deploy.sh` | Every deploy after that, run as the app user. |
| `travel-crm.service` | The systemd unit for the monolith. |
| `nginx/travel-crm.conf.template` | The Nginx site for all three apps. |

## Before you start

- **The monolith has not yet run against production settings.** Deploy to a
  staging domain first. Run `Services/e2e-tests` against it and log in to both
  apps before moving the live domain.
- **A server:** Ubuntu 22.04 or 24.04, 2 vCPU and 4 GB RAM or more. The
  frontend builds need about 2 GB.
- **DNS:** A records for `example.com`, `www.example.com`, `admin.example.com`
  and `api.example.com`, all pointing at the server.
- **Migrations:** apply them the way you do today
  (`node Services/migrate-all.mjs`). The monolith never migrates.

## First deploy

**1. Set up the server** (as root). Copy this folder to the server and run:

```bash
scp -r deploy/vps root@<server>:/root/vps
ssh root@<server>
CLIENT_DOMAIN=example.com ADMIN_DOMAIN=admin.example.com API_DOMAIN=api.example.com \
REPO_URL=git@github.com:LushWare/<repo>.git \
bash /root/vps/setup-server.sh
```

It installs Node 22, Nginx, certbot and ufw, creates the `deploy` user,
clones the `monolith` branch into `/srv/travel-crm`, and installs the systemd
unit and the Nginx site. It also lets `deploy` restart only this one service.

On the first run, the clone fails and the script prints an SSH public key. Add
it on GitHub as a read-only deploy key (repo **Settings → Deploy keys**), then
run the same command again.

Add `CERTBOT_EMAIL=you@example.com` to get HTTPS certificates in the same run,
once DNS already points at the server. Otherwise the script prints the certbot
command to run later.

**2. Fill in the environment** (as `deploy`):

```bash
sudo -iu deploy
cd /srv/travel-crm
cp Server/.env.example Server/.env && chmod 600 Server/.env
nano Server/.env
```

In `Server/.env`, besides the secrets, set:

```ini
NODE_ENV=production
PORT=3000
MONOLITH_HOST=127.0.0.1
CLIENT_URL=https://example.com
MANAGEMENT_URL=https://admin.example.com
# Nginx also serves the Client on www.example.com; browsers may only call the
# API from these origins (CLIENT_URL, MANAGEMENT_URL and this list).
MONOLITH_CORS_EXTRA_ORIGINS=https://www.example.com
```

`JWT_SECRET`, `INTERNAL_SERVICE_KEY` and `INTERNAL_EVENTS_TOKEN` must each
have one value for every service, so leave their commented `PREFIX__`
overrides commented.

Create the frontend build settings from their templates. In both files,
`VITE_API_URL=https://api.example.com/api/v1` is required:

```bash
cp Client/.env.example Client/.env.production          # plus the company/brand values
cp Management/.env.example Management/.env.production
```

**3. Deploy:**

```bash
/srv/travel-crm/deploy/vps/deploy.sh --no-pull
```

**4. Check** `https://api.example.com/health`, open both apps, and log in.

## Every deploy after that

```bash
sudo -iu deploy
/srv/travel-crm/deploy/vps/deploy.sh
```

`deploy.sh` does these steps, in order, and stops at the first failure:

1. Checks that `Server/.env` exists and that both frontend `.env.production`
   files set `VITE_API_URL`. Management falls back to the production API when
   that value is missing.
2. Fast-forwards the branch. It refuses if tracked files have local changes.
3. Runs `Server` `sync:check`, refusing a `Server/modules` copy that is behind
   `Services/`.
4. Builds Management, then Client, into `dist-next/`. The live sites keep
   serving the old build meanwhile.
5. Installs `Server` dependencies, regenerates the Prisma clients and restarts
   the service.
6. Waits up to 90 s for `/health`, `/api/v1/packages` and `/api/v1/vacancies`.
   The last two go through the gateway to two services and the database.
7. Only then swaps the new frontend builds into `dist/`.

If the API doesn't become healthy, the old frontends stay live. The script
prints the service log and the rollback command.

The API is down for a few seconds on every restart, because one process runs
everything. `npm ci` also replaces `Server/node_modules` underneath the running
process just before the restart.

## Rolling back

```bash
cd /srv/travel-crm
git checkout <previous commit>        # deploy.sh prints it
deploy/vps/deploy.sh --no-pull
# later, to follow the branch again:
git checkout monolith
```

A rollback doesn't undo migrations.

## Operating it

| Task | Command |
|---|---|
| Logs | `sudo journalctl -u travel-crm -f` |
| Status | `sudo systemctl status travel-crm` |
| Restart | `sudo systemctl restart travel-crm` |
| Nginx config check | `sudo nginx -t && sudo systemctl reload nginx` (as root) |
| Renew certificates | automatic (certbot's systemd timer); test with `certbot renew --dry-run` |

systemd restarts the monolith 5 s after any crash. One process runs every
service, so a single failed startup takes all of them down. The most common
cause is lead-service losing the Supabase pooler while it connects; the
restart brings them back.

## Webhooks and the live domain

These providers call the API directly: ElevenLabs (`/api/v1/webhooks/voice/*`),
Duffel (`/api/v1/webhooks/duffel-flights`), and Meta, WhatsApp and Google Ads
(`/api/v1/webhooks/*`). If the API domain stays the same, nothing changes. If
it moves, update each provider, and run `node Services/setup-voice-agent.mjs
--apply` so ElevenLabs gets the new tool URLs.

To move the live domain from GCP:

1. Bring the VPS up on staging subdomains and verify it there.
2. Lower the DNS TTL a day ahead.
3. Point the records at the VPS.

To switch back, point DNS back at GCP. Both use the same Supabase database.

## Behind Cloudflare

The gateway trusts exactly one proxy hop, and Nginx overwrites
`X-Forwarded-For` with the address it sees. With Cloudflare in front, that
address is a Cloudflare IP, so every visitor would share one rate-limit bucket.
In that case, enable Nginx's `realip` module with Cloudflare's IP ranges and
`real_ip_header CF-Connecting-IP`, so `$remote_addr` is the real client again.
