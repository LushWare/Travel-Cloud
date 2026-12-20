import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import cors from 'cors';
import express from 'express';
import { resolveAllowedOrigins, withCorsGuard } from '../src/cors.js';

const CLIENT = 'https://app.example.com';
const ADMIN = 'https://admin.example.com';

// Stands in for the copied gateway: like the real one, its own cors() lets
// every origin in, and a route sets a CORS header of its own.
function permissiveGateway() {
  const app = express();
  app.use(cors({ origin: (_origin, cb) => cb(null, true), credentials: true }));
  app.get('/api/v1/packages', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json({ ok: true });
  });
  return app;
}

let server;
async function start(origins = [CLIENT, ADMIN]) {
  server = http.createServer(withCorsGuard(permissiveGateway(), origins));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}
afterEach(async () => {
  if (server?.listening) await new Promise((r) => server.close(r));
});

describe('resolveAllowedOrigins', () => {
  it('allows CLIENT_URL and MANAGEMENT_URL', () => {
    const origins = resolveAllowedOrigins({ CLIENT_URL: CLIENT, MANAGEMENT_URL: ADMIN });
    expect(origins).toEqual([CLIENT, ADMIN]);
  });

  it('drops a trailing slash and any path', () => {
    const origins = resolveAllowedOrigins({ CLIENT_URL: 'https://app.example.com/', MANAGEMENT_URL: 'https://admin.example.com/login' });
    expect(origins).toEqual([CLIENT, ADMIN]);
  });

  it('adds comma-separated MONOLITH_CORS_EXTRA_ORIGINS', () => {
    const origins = resolveAllowedOrigins({ CLIENT_URL: CLIENT, MONOLITH_CORS_EXTRA_ORIGINS: ' https://www.example.com , https://example.com' });
    expect(origins).toEqual([CLIENT, 'https://www.example.com', 'https://example.com']);
  });

  it('lists an origin given twice once', () => {
    const origins = resolveAllowedOrigins({ CLIENT_URL: CLIENT, MANAGEMENT_URL: `${CLIENT}/` });
    expect(origins).toEqual([CLIENT]);
  });

  it('throws on a value without a scheme', () => {
    expect(() => resolveAllowedOrigins({ CLIENT_URL: 'app.example.com' }))
      .toThrow('CLIENT_URL must be a full URL such as https://app.example.com, got "app.example.com"');
  });

  it('throws when neither URL is set', () => {
    expect(() => resolveAllowedOrigins({}))
      .toThrow('Set CLIENT_URL and MANAGEMENT_URL in Server/.env');
  });

  it('throws when the URLs are blank', () => {
    expect(() => resolveAllowedOrigins({ CLIENT_URL: '  ', MANAGEMENT_URL: '' }))
      .toThrow('Set CLIENT_URL and MANAGEMENT_URL in Server/.env');
  });

  it('takes the local dev frontends from the env like any other origin', () => {
    expect(resolveAllowedOrigins({ CLIENT_URL: 'http://localhost:5173', MANAGEMENT_URL: 'http://localhost:5174' }))
      .toEqual(['http://localhost:5173', 'http://localhost:5174']);
  });
});

describe('withCorsGuard', () => {
  it('reflects an allowed origin', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/v1/packages`, { headers: { Origin: ADMIN } });
    expect(res.headers.get('access-control-allow-origin')).toBe(ADMIN);
  });

  it('allows credentials for an allowed origin', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/v1/packages`, { headers: { Origin: CLIENT } });
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
  });

  it('sends no CORS headers to another origin even though the gateway allows all', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/v1/packages`, { headers: { Origin: 'https://evil.example' } });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('keeps a route from widening an allowed origin to *', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/v1/packages`, { headers: { Origin: CLIENT } });
    expect(res.headers.get('access-control-allow-origin')).toBe(CLIENT);
  });

  it('still serves a request with no Origin header', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/v1/packages`);
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
  });

  it('answers an allowed preflight with 204 and the allowed methods', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/v1/packages`, {
      method: 'OPTIONS',
      headers: { Origin: CLIENT, 'Access-Control-Request-Method': 'POST' },
    });
    expect([res.status, res.headers.get('access-control-allow-methods')]).toEqual([204, 'GET,HEAD,PUT,PATCH,POST,DELETE']);
  });

  it('reflects the requested headers on an allowed preflight', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/v1/packages`, {
      method: 'OPTIONS',
      headers: { Origin: CLIENT, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-request-id' },
    });
    expect(res.headers.get('access-control-allow-headers')).toBe('content-type,x-request-id');
  });

  it('gives a preflight from another origin no CORS headers', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/v1/packages`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('matches origins exactly, port included', async () => {
    const base = await start(['http://localhost:5173']);
    const res = await fetch(`${base}/api/v1/packages`, { headers: { Origin: 'http://localhost:5174' } });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});
