import { describe, expect, it } from 'vitest';
import {
  dropDotenvConfig, importSpecifiers, packageName, patchPrismaSchema, referencedPackageNames, renamePackage, scopeProcessEnv,
} from '../scripts/lib/transform.js';

describe('scopeProcessEnv', () => {
  it('points process.env at the service view', () => {
    const { source } = scopeProcessEnv('const p = process.env.PORT;', 'lead-service');
    expect(source).toBe('const p = globalThis.__monolithEnv["lead-service"].PORT;');
  });

  it('rewrites bracket access', () => {
    const { source } = scopeProcessEnv('process.env[name]', 'auth-service');
    expect(source).toBe('globalThis.__monolithEnv["auth-service"][name]');
  });

  it('counts every occurrence', () => {
    expect(scopeProcessEnv('process.env.A || process.env.B', 'x').count).toBe(2);
  });

  it('leaves identifiers that only start with process.env alone', () => {
    expect(scopeProcessEnv('process.environment', 'x').count).toBe(0);
  });
});

describe('renamePackage', () => {
  it('rewrites a static import', () => {
    expect(renamePackage("import { z } from 'zod';", 'zod', 'zod-v3').source).toBe("import { z } from 'zod-v3';");
  });

  it('keeps a subpath', () => {
    expect(renamePackage('import x from "zod/v4";', 'zod', 'zod-v3').source).toBe('import x from "zod-v3/v4";');
  });

  it('rewrites a dynamic import', () => {
    expect(renamePackage("await import('zod')", 'zod', 'zod-v3').source).toBe("await import('zod-v3')");
  });

  it('rewrites a side-effect import', () => {
    expect(renamePackage("import 'zod';", 'zod', 'zod-v3').source).toBe("import 'zod-v3';");
  });

  it('leaves a package that only shares a prefix alone', () => {
    expect(renamePackage("import x from 'zodiac';", 'zod', 'zod-v3').count).toBe(0);
  });

  it('leaves the name inside an ordinary string alone', () => {
    expect(renamePackage("const lib = 'zod';", 'zod', 'zod-v3').count).toBe(0);
  });

  it('rewrites a scoped package', () => {
    const { source } = renamePackage("import { PrismaClient } from '@prisma/client';", '@prisma/client', '#prisma/lead-service');
    expect(source).toBe("import { PrismaClient } from '#prisma/lead-service';");
  });

  it('throws on a subpath when subpaths are not allowed', () => {
    expect(() => renamePackage("import x from '@prisma/client/runtime/library';", '@prisma/client', '#prisma/x', { allowSubpath: false }))
      .toThrow("Cannot rewrite subpath import '@prisma/client/runtime/library'");
  });
});

describe('dropDotenvConfig', () => {
  it('turns the import into a comment', () => {
    expect(dropDotenvConfig("import 'dotenv/config';\nimport x from 'y';").source)
      .toBe("// [monolith] env is loaded once per service by Server/src/env.js\nimport x from 'y';");
  });

  it('keeps a CRLF line ending', () => {
    expect(dropDotenvConfig("import 'dotenv/config';\r\nx").source)
      .toBe('// [monolith] env is loaded once per service by Server/src/env.js\r\nx');
  });

  it('leaves other dotenv usage alone', () => {
    expect(dropDotenvConfig("import dotenv from 'dotenv';").count).toBe(0);
  });
});

describe('patchPrismaSchema', () => {
  const schema = [
    'generator client {',
    '  provider        = "prisma-client-js"',
    '  previewFeatures = ["multiSchema"]',
    '}',
    'datasource db {',
    '  provider  = "postgresql"',
    '  url       = env("DATABASE_URL")',
    '  directUrl = env("DIRECT_URL")',
    '}',
    '',
  ].join('\n');

  it('sends the generated client to the module generated folder', () => {
    expect(patchPrismaSchema(schema, 'LEAD', [])).toContain('  output          = "../generated/prisma"\n');
  });

  it('renames the database variables with the service prefix', () => {
    const out = patchPrismaSchema(schema, 'LEAD', ['DATABASE_URL', 'DIRECT_URL']);
    expect([out.includes('env("LEAD__DATABASE_URL")'), out.includes('env("LEAD__DIRECT_URL")')]).toEqual([true, true]);
  });

  it('refuses a schema that already chooses its output', () => {
    const withOutput = schema.replace('previewFeatures', 'output = "x"\n  previewFeatures');
    expect(() => patchPrismaSchema(withOutput, 'LEAD', [])).toThrow('schema already sets a generator output');
  });

  it('refuses a schema without a client generator', () => {
    expect(() => patchPrismaSchema('datasource db {}', 'LEAD', [])).toThrow('schema has no prisma-client-js generator block');
  });
});

describe('importSpecifiers', () => {
  it('finds static, side-effect, re-export and dynamic imports', () => {
    const source = [
      "import a from './a.js';",
      "import { b,\n  c } from 'pkg';",
      "import './side.js';",
      "export { d } from '../d.js';",
      "export * from '@scope/e';",
      "const f = await import('node:fs');",
    ].join('\n');
    expect(importSpecifiers(source).sort()).toEqual(['../d.js', './a.js', './side.js', '@scope/e', 'node:fs', 'pkg']);
  });
});

describe('referencedPackageNames', () => {
  it('finds a package named as a pino transport target', () => {
    const source = "pino({ transport: { target: 'pino-pretty', options: { colorize: true } } });";
    expect(referencedPackageNames(source, ['pino-pretty', 'vitest'])).toEqual(['pino-pretty']);
  });

  it('finds a double-quoted name with a subpath', () => {
    expect(referencedPackageNames('load("pino-pretty/lib")', ['pino-pretty'])).toEqual(['pino-pretty']);
  });

  it('ignores a name inside a longer string', () => {
    expect(referencedPackageNames("const msg = 'run prisma generate';", ['prisma'])).toEqual([]);
  });

  it('ignores a name in a line comment', () => {
    expect(referencedPackageNames("// load 'prisma' lazily\nconst x = 1;", ['prisma'])).toEqual([]);
  });

  it('ignores a name in a block comment', () => {
    expect(referencedPackageNames("/* uses 'prisma' */ const x = 1;", ['prisma'])).toEqual([]);
  });

  it('ignores a name in backticks', () => {
    expect(referencedPackageNames('// `prisma` is a parameter\nx', ['prisma'])).toEqual([]);
  });
});

describe('packageName', () => {
  it('keeps the scope of a scoped package', () => {
    expect(packageName('@travel-crm/pricing-engine/meals')).toBe('@travel-crm/pricing-engine');
  });

  it('drops the subpath of a plain package', () => {
    expect(packageName('zod/v4')).toBe('zod');
  });
});
