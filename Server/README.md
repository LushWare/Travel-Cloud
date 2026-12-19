# Travel CRM monolith

All 13 services from `Services/` plus the gateway, running in one Node process
and serving the same `/api/v1/*` API on the same port (3000). The frontends and
the Postgres database are unchanged.

`Services/` stays the source of truth. `modules/` is a generated copy: never
edit it by hand. Change the service, then run `npm run sync`.

## How it works

```
                 ┌──────────────────── one process ─────────────────────┐
Client/Mgmt ──→  │ gateway :3000 ──→ auth 127.0.0.1:4101                │
                 │                ──→ user 127.0.0.1:4102  ...           │ ──→ Postgres
                 │                ──→ recommendation 127.0.0.1:4113      │    (same schemas)
                 └──────────────────────────────────────────────────────┘
```

- **The gateway is copied unchanged.** It still proxies each route to its
  service, so routing order, JWT checks, rate limits, header stripping and
  error shapes are exactly what the microservice gateway does. Only the gateway
  listens publicly; every service binds `127.0.0.1` on `4100 + (port - 3000)`.
- **Service-to-service calls are unchanged.** Every `*_SERVICE_URL` is
  overridden with the loopback address of that service, so the existing HTTP
  clients, `x-internal-token` checks and timeouts behave as before.
- **Each service has its own environment.** `process.env` in a copied service
  is a view of that service's own `env/<service>.env`. As with dotenv, a real
  environment variable wins over the file, and `<PREFIX>__NAME` in the real
  environment sets NAME for one service only (`LEAD__OPENAI_MODEL=...`).
  `PORT`, the service URLs, `K_SERVICE` and `CLOUD_RUN_JOB` are managed by the
  monolith (see `monolith.config.js`).
- **Each schema has its own Prisma client**, generated into
  `modules/<service>/generated/prisma` and imported as `#prisma/<service>`.
  Each client reads its own `<PREFIX>__DATABASE_URL`, filled in from that
  service's env file. The monolith never runs migrations: keep using
  `node Services/migrate-all.mjs`.
- **Different major versions of one package stay separate.** Where services
  need different majors (zod 3 and zod 4, google-auth-library 9/10/11), the
  extra majors are installed under an alias (`zod-v3`) and those services'
  imports are rewritten to it.

The generator (`scripts/sync-from-services.mjs`) makes these line-for-line
rewrites in the copy, then checks that every import resolves. If any check
fails, it writes nothing:

| In `Services/` | In `modules/` |
|---|---|
| `process.env` | `globalThis.__monolithEnv["<service>"]` |
| `import 'dotenv/config'` | a comment (env is loaded by `src/env.js`) |
| `'@prisma/client'` | `'#prisma/<service>'` |
| `'zod'` in a zod-3 service | `'zod-v3'` |

## Setup

```bash
cd Server
npm install
npm run db:generate     # one Prisma client per schema
npm run env:copy        # Services/<service>/.env -> env/<service>.env (prints names only)
npm run dev             # or: npm start
```

Stop the microservice stack first, or run the monolith on another port:
`PORT=4000 npm start`. The internal ports (4101–4113) do not collide with the
stack's (3001–3013), so both can run side by side for comparison.

Monolith-level settings can go in `Server/.env` or the real environment:
`PORT`, `NODE_ENV`, `MONOLITH_HOST` (default `0.0.0.0`),
`MONOLITH_INTERNAL_PORT_BASE` (default `4100`), `MONOLITH_LOG_LEVEL`.
Anything set there applies to every service.

## Keeping it in sync

```bash
npm run sync          # regenerate modules/ and package.json dependencies
npm run sync:check    # exit 1 if modules/ is behind Services/ (for CI)
```

When the sync reports changed dependencies, run `npm install` and
`npm run db:generate` again.

## Differences from the microservices

- One process: a startup failure in any service (for example user-service
  failing `prisma.$connect()`) stops the whole monolith, where it would stop
  one container.
- Cloud Run service-to-service ID tokens are not minted: `K_SERVICE` is hidden
  from the services because their calls to each other never leave the process.
- Libraries that read `process.env` directly (not through a service's code)
  see the real environment plus every variable that all services agree on.
  The monolith logs the names of variables that differ between services at
  startup.

## Tests

`npm test` covers the monolith's own code: the environment views, the port
topology, the listen patch and the generator's transforms. The services' own
test suites stay in `Services/`. To check the whole monolith end to end, run
`Services/e2e-tests` against it on port 3000.
