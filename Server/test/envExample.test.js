import { describe, expect, it } from 'vitest';
import { buildEnvExample, envReads, parseEnvExample } from '../scripts/lib/envExample.js';

describe('parseEnvExample', () => {
  it('keeps the comment block directly above a variable', () => {
    expect(parseEnvExample('# key for x\nX=1\n')).toEqual([{ name: 'X', value: '1', comment: ['# key for x'] }]);
  });

  it('drops a comment separated from the variable by a blank line', () => {
    expect(parseEnvExample('# section\n\nX=1')[0].comment).toEqual([]);
  });

  it('keeps the raw value text, quotes included', () => {
    expect(parseEnvExample('X="a b"')[0].value).toBe('"a b"');
  });

  it('reads CRLF files', () => {
    expect(parseEnvExample('A=1\r\nB=2\r\n').map((e) => e.name)).toEqual(['A', 'B']);
  });
});

describe('envReads', () => {
  it('finds a dot read without a default', () => {
    expect(envReads('const k = process.env.JWT_SECRET;')).toEqual(new Map([['JWT_SECRET', false]]));
  });

  it('marks a read with || as having a default', () => {
    expect(envReads("process.env.PORT || 3001").get('PORT')).toBe(true);
  });

  it('marks a read with ?? as having a default', () => {
    expect(envReads("process.env.LEVEL ?? 'info'").get('LEVEL')).toBe(true);
  });

  it('finds a bracket read with a string literal', () => {
    expect(envReads("process.env['GEMINI_MODEL']").get('GEMINI_MODEL')).toBe(false);
  });

  it('finds destructured reads and their defaults', () => {
    const reads = envReads("const { EMAIL_HOST, EMAIL_PORT = '587' } = process.env;");
    expect([...reads]).toEqual([['EMAIL_HOST', false], ['EMAIL_PORT', true]]);
  });

  it('counts a variable as defaulted only if every read has a default', () => {
    expect(envReads('process.env.X || 1; process.env.X;').get('X')).toBe(false);
  });
});

describe('buildEnvExample', () => {
  const service = (dir, prefix, exampleText, reads = {}) => ({
    dir, prefix, example: parseEnvExample(exampleText), reads: new Map(Object.entries(reads)),
  });

  it('lists a shared variable once with the services that use it', () => {
    const out = buildEnvExample({
      services: [service('auth-service', 'AUTH', 'JWT_SECRET=s'), service('gateway', 'GATEWAY', 'JWT_SECRET=s')],
      managed: new Set(),
      header: [],
    });
    expect(out).toContain('# used by: auth, gateway\nJWT_SECRET=s\n');
  });

  it('suggests a commented override for a service whose example differs', () => {
    const out = buildEnvExample({
      services: [
        service('a-service', 'A', 'M=x'), service('b-service', 'B', 'M=x'), service('c-service', 'C', 'M=y'),
      ],
      managed: new Set(),
      header: [],
    });
    expect(out).toContain('M=x\n# C__M=y');
  });

  it('leaves out variables the monolith manages', () => {
    const out = buildEnvExample({
      services: [service('auth-service', 'AUTH', 'PORT=3001\nX=1')],
      managed: new Set(['PORT']),
      header: [],
    });
    expect(out.includes('PORT=')).toBe(false);
  });

  it('puts a variable used by one service under that service heading', () => {
    const out = buildEnvExample({ services: [service('flight-service', 'FLIGHT', 'DUFFEL_ACCESS_TOKEN=t')], managed: new Set(), header: [] });
    expect(out).toMatch(/# ─── flight-service ─+\n\nDUFFEL_ACCESS_TOKEN=t/);
  });

  it('flags a variable the code needs that no example mentions', () => {
    const out = buildEnvExample({ services: [service('flight-service', 'FLIGHT', '', { FLIGHT_PROVIDER: false })], managed: new Set(), header: [] });
    expect(out).toContain('# not in any .env.example; read by the code with no default\nFLIGHT_PROVIDER=');
  });

  it('marks an unlisted variable with a code default as optional', () => {
    const out = buildEnvExample({ services: [service('flight-service', 'FLIGHT', '', { TIMEOUT_MS: true })], managed: new Set(), header: [] });
    expect(out).toContain('# not in any .env.example; optional, the code has a default\nTIMEOUT_MS=');
  });
});
