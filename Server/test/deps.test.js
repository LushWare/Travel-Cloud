import { describe, expect, it } from 'vitest';
import { aliasName, mergeDependencies, parseRange } from '../scripts/lib/deps.js';

describe('parseRange', () => {
  it('parses a caret range', () => {
    expect(parseRange('^4.4.3')).toEqual({ op: '^', major: 4, minor: 4, patch: 3 });
  });

  it('parses a prerelease', () => {
    expect(parseRange('^1.4.5-lts.1')).toEqual({ op: '^', major: 1, minor: 4, patch: 5 });
  });

  it('returns null for a non-semver range', () => {
    expect(parseRange('file:../shared')).toBeNull();
  });
});

describe('aliasName', () => {
  it('names a 0.x alias by its minor', () => {
    expect(aliasName('pdfkit', '0.15')).toBe('pdfkit-v0_15');
  });
});

describe('mergeDependencies', () => {
  it('keeps the highest range within one major', () => {
    const { dependencies } = mergeDependencies([
      { id: 'a', dependencies: { axios: '^1.7.7' } },
      { id: 'b', dependencies: { axios: '^1.19.0' } },
    ]);
    expect(dependencies).toEqual({ axios: '^1.19.0' });
  });

  it('gives the real name to the major most services use', () => {
    const { dependencies } = mergeDependencies([
      { id: 'a', dependencies: { zod: '^3.23.0' } },
      { id: 'b', dependencies: { zod: '^4.4.3' } },
      { id: 'c', dependencies: { zod: '^4.4.3' } },
    ]);
    expect(dependencies).toEqual({ zod: '^4.4.3', 'zod-v3': 'npm:zod@^3.23.0' });
  });

  it('rewrites only the services on the other major', () => {
    const { rewrites } = mergeDependencies([
      { id: 'a', dependencies: { zod: '^3.23.0' } },
      { id: 'b', dependencies: { zod: '^4.4.3' } },
      { id: 'c', dependencies: { zod: '^4.4.3' } },
    ]);
    expect(rewrites).toEqual({ a: { zod: 'zod-v3' } });
  });

  it('breaks a tie in favour of the newer major', () => {
    const { dependencies } = mergeDependencies([
      { id: 'a', dependencies: { lib: '^9.0.0' } },
      { id: 'b', dependencies: { lib: '^11.0.0' } },
    ]);
    expect(dependencies.lib).toBe('^11.0.0');
  });

  it('treats different 0.x minors as different versions', () => {
    const { dependencies } = mergeDependencies([
      { id: 'a', dependencies: { pdfkit: '^0.15.0' } },
      { id: 'b', dependencies: { pdfkit: '^0.14.0' } },
      { id: 'c', dependencies: { pdfkit: '^0.15.2' } },
    ]);
    expect(dependencies).toEqual({ pdfkit: '^0.15.2', 'pdfkit-v0_14': 'npm:pdfkit@^0.14.0' });
  });

  it('warns when an exact pin is widened', () => {
    const { warnings } = mergeDependencies([
      { id: 'a', dependencies: { vitest: '4.1.10' } },
      { id: 'b', dependencies: { vitest: '^4.1.11' } },
    ]);
    expect(warnings).toEqual(['vitest: exact pin 4.1.10 widened to ^4.1.11']);
  });

  it('throws on a range it cannot compare', () => {
    expect(() => mergeDependencies([{ id: 'a', dependencies: { x: 'latest' } }]))
      .toThrow('a: unsupported version range for x: "latest"');
  });
});
