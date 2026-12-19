import { describe, expect, it } from 'vitest';
import { buildTopology, createServiceEnv, installEnvironment } from '../src/env.js';

const MODULES = [
  { dir: 'auth-service', port: 3001, urlEnv: 'AUTH_SERVICE_URL' },
  { dir: 'lead-service', port: 3004, urlEnv: 'LEAD_SERVICE_URL' },
  { dir: 'gateway', port: 3000, public: true },
];

const view = (overrides = {}) => createServiceEnv({
  prefix: 'LEAD',
  fileVars: {},
  osEnv: {},
  allPrefixes: ['AUTH', 'LEAD', 'GATEWAY'],
  ...overrides,
});

describe('buildTopology', () => {
  it('puts a service on the internal base plus its offset from 3000', () => {
    const { services } = buildTopology(MODULES, {});
    expect(services.find((s) => s.dir === 'lead-service').listenPort).toBe(4104);
  });

  it('binds services to loopback only', () => {
    const { services } = buildTopology(MODULES, {});
    expect(services.find((s) => s.dir === 'auth-service').host).toBe('127.0.0.1');
  });

  it('puts the gateway on PORT', () => {
    const { services } = buildTopology(MODULES, { PORT: '8080' });
    expect(services.find((s) => s.dir === 'gateway').listenPort).toBe(8080);
  });

  it('defaults the gateway to port 3000 on all interfaces', () => {
    const gateway = buildTopology(MODULES, {}).services.find((s) => s.dir === 'gateway');
    expect([gateway.listenPort, gateway.host]).toEqual([3000, '0.0.0.0']);
  });

  it('honours MONOLITH_INTERNAL_PORT_BASE', () => {
    const { serviceUrls } = buildTopology(MODULES, { MONOLITH_INTERNAL_PORT_BASE: '5000' });
    expect(serviceUrls.AUTH_SERVICE_URL).toBe('http://127.0.0.1:5001');
  });

  it('maps every service URL variable to its loopback address', () => {
    const { serviceUrls } = buildTopology(MODULES, {});
    expect(serviceUrls).toEqual({
      AUTH_SERVICE_URL: 'http://127.0.0.1:4101',
      LEAD_SERVICE_URL: 'http://127.0.0.1:4104',
    });
  });

  it('throws when PORT collides with an internal port', () => {
    expect(() => buildTopology(MODULES, { PORT: '4104' })).toThrow('Port 4104 is assigned to both lead-service and gateway');
  });

  it('throws when PORT is not a number', () => {
    expect(() => buildTopology(MODULES, { PORT: 'abc' })).toThrow('PORT must be a port number, got "abc"');
  });
});

describe('createServiceEnv', () => {
  it('returns a value from the service env file', () => {
    expect(view({ fileVars: { OPENAI_MODEL: 'luna' } }).OPENAI_MODEL).toBe('luna');
  });

  it('lets the real environment win over the env file, as dotenv does', () => {
    const env = view({ fileVars: { NODE_ENV: 'development' }, osEnv: { NODE_ENV: 'production' } });
    expect(env.NODE_ENV).toBe('production');
  });

  it('lets a prefixed real variable override the plain one for this service', () => {
    const env = view({ osEnv: { OPENAI_MODEL: 'shared', LEAD__OPENAI_MODEL: 'lead-only' } });
    expect(env.OPENAI_MODEL).toBe('lead-only');
  });

  it('ignores another service\'s prefixed variable', () => {
    const env = view({ osEnv: { AUTH__JWT_SECRET: 'auth-secret' } });
    expect(env.JWT_SECRET).toBeUndefined();
  });

  it('returns undefined for a variable only another service defines', () => {
    expect(view({ fileVars: {} }).SKIP_OTP).toBeUndefined();
  });

  it('returns a forced value over the env file', () => {
    const env = view({ fileVars: { USER_SERVICE_URL: 'https://user.run.app' }, forced: { USER_SERVICE_URL: 'http://127.0.0.1:4102' } });
    expect(env.USER_SERVICE_URL).toBe('http://127.0.0.1:4102');
  });

  it('hides K_SERVICE even when the platform sets it', () => {
    expect(view({ osEnv: { K_SERVICE: 'travel-crm' } }).K_SERVICE).toBeUndefined();
  });

  it('keeps a write local to the service that made it', () => {
    const osEnv = { LOG_LEVEL: 'info' };
    const lead = view({ osEnv });
    lead.LOG_LEVEL = 'debug';
    expect([lead.LOG_LEVEL, osEnv.LOG_LEVEL]).toEqual(['debug', 'info']);
  });

  it('stringifies written values like process.env does', () => {
    const env = view();
    env.RETRIES = 3;
    expect(env.RETRIES).toBe('3');
  });

  it('treats a deleted variable as unset', () => {
    const env = view({ fileVars: { SKIP_OTP: 'true' } });
    delete env.SKIP_OTP;
    expect('SKIP_OTP' in env).toBe(false);
  });

  it('supports destructuring', () => {
    const { EMAIL_HOST, EMAIL_PORT } = view({ fileVars: { EMAIL_HOST: 'smtp.test', EMAIL_PORT: '587' } });
    expect([EMAIL_HOST, EMAIL_PORT]).toEqual(['smtp.test', '587']);
  });

  it('lists own keys with prefixes stripped and foreign prefixes left out', () => {
    const env = view({
      fileVars: { A: '1' },
      osEnv: { B: '2', LEAD__C: '3', AUTH__D: '4', K_SERVICE: 'x' },
      forced: { PORT: '4104' },
    });
    expect(Object.keys(env).sort()).toEqual(['A', 'B', 'C', 'PORT']);
  });

  it('spreads into a plain object with the resolved values', () => {
    const env = view({ fileVars: { A: 'file' }, osEnv: { A: 'os' } });
    expect({ ...env }).toEqual({ A: 'os' });
  });
});

describe('installEnvironment', () => {
  const topology = buildTopology(MODULES, {});
  const files = {
    'auth-service': { JWT_SECRET: 's1', DATABASE_URL: 'postgres://auth', INTERNAL_SERVICE_KEY: 'k' },
    'lead-service': { DATABASE_URL: 'postgres://lead', INTERNAL_SERVICE_KEY: 'k', LEAD_SERVICE_URL: 'https://lead.run.app' },
    gateway: { JWT_SECRET: 's2', INTERNAL_SERVICE_KEY: 'k' },
  };
  const readFile = (_dir, dir) => ({ vars: files[dir] || {}, found: dir in files, file: `${dir}.env` });
  const install = () => {
    const osEnv = {};
    const target = {};
    const result = installEnvironment({ topology, envDir: 'env', osEnv, target, readFile });
    return { osEnv, target, result };
  };

  it('gives each service its own PORT', () => {
    const { target } = install();
    expect(target.__monolithEnv['lead-service'].PORT).toBe('4104');
  });

  it('gives each service its own value of a variable the services disagree on', () => {
    const { target } = install();
    expect([target.__monolithEnv['auth-service'].JWT_SECRET, target.__monolithEnv.gateway.JWT_SECRET]).toEqual(['s1', 's2']);
  });

  it('overrides a service URL from an env file with the loopback URL', () => {
    const { target } = install();
    expect(target.__monolithEnv['lead-service'].LEAD_SERVICE_URL).toBe('http://127.0.0.1:4104');
  });

  it('publishes each service database URL under its prefix for Prisma', () => {
    const { osEnv } = install();
    expect([osEnv.AUTH__DATABASE_URL, osEnv.LEAD__DATABASE_URL]).toEqual(['postgres://auth', 'postgres://lead']);
  });

  it('publishes a variable every defining service agrees on', () => {
    const { osEnv } = install();
    expect(osEnv.INTERNAL_SERVICE_KEY).toBe('k');
  });

  it('keeps a disagreeing variable out of the process environment', () => {
    const { osEnv } = install();
    expect(osEnv.JWT_SECRET).toBeUndefined();
  });

  it('reports disagreeing variables by name', () => {
    const { result } = install();
    expect(result.conflicting).toEqual(['DATABASE_URL', 'JWT_SECRET']);
  });

  it('publishes service URLs for code outside the scoped views', () => {
    const { osEnv } = install();
    expect(osEnv.AUTH_SERVICE_URL).toBe('http://127.0.0.1:4101');
  });

  it('reports services with no env file', () => {
    const { result } = install();
    expect(result.missingFiles).toEqual([]);
  });
});
