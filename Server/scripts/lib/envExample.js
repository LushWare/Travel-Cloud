// Builds Server/.env.example: one file covering every variable any service
// reads, taken from the services' own .env.example files plus the variables
// their code actually reads. Pure functions: the generator does the I/O.

/** Parse a .env.example into [{ name, value, comment: string[] }], keeping the raw value text. */
export function parseEnvExample(text) {
  const entries = [];
  let comment = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line.trim()) { comment = []; continue; }
    if (line.trimStart().startsWith('#')) { comment.push(line.trim()); continue; }
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
    if (m) entries.push({ name: m[1], value: m[2].trim(), comment });
    comment = [];
  }
  return entries;
}

/**
 * Variables a source file reads from process.env, and whether each read has a
 * fallback in code (`process.env.X || ...`, `?? ...`, or a destructuring default).
 * Returns Map(name -> hasDefault).
 */
export function envReads(source) {
  const reads = new Map();
  const note = (name, hasDefault) => reads.set(name, (reads.get(name) ?? true) && hasDefault);
  for (const m of source.matchAll(/\bprocess\.env(?:\.([A-Z][A-Z0-9_]*)|\[\s*(['"])([A-Z][A-Z0-9_]*)\2\s*\])(\s*(?:\|\||\?\?))?/g)) {
    note(m[1] || m[3], Boolean(m[4]));
  }
  for (const m of source.matchAll(/\{([^{}]*)\}\s*=\s*process\.env\b/g)) {
    for (const part of m[1].split(',')) {
      const d = /^\s*([A-Z][A-Z0-9_]*)(?:\s*:\s*\w+)?\s*(=)?/.exec(part);
      if (d) note(d[1], Boolean(d[2]));
    }
  }
  return reads;
}

const mostCommon = (values) => {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
};

const short = (dir) => dir.replace(/-service$/, '');

/**
 * @param services [{ dir, prefix, example: parseEnvExample(...), reads: Map(name -> hasDefault) }] in module order
 * @param managed  Set of names the monolith sets itself (left out)
 * @param header   lines written at the top, including the monolith-level settings
 */
export function buildEnvExample({ services, managed, header }) {
  const names = new Map(); // name -> [{ service, example?, read? }]
  for (const s of services) {
    const exampleByName = new Map(s.example.map((e) => [e.name, e]));
    for (const name of new Set([...exampleByName.keys(), ...s.reads.keys()])) {
      if (managed.has(name)) continue;
      if (!names.has(name)) names.set(name, []);
      names.get(name).push({ service: s, example: exampleByName.get(name), hasDefault: s.reads.get(name) });
    }
  }

  const render = (name, uses, { showUsers }) => {
    const out = [];
    const withExample = uses.filter((u) => u.example);
    const comment = withExample.find((u) => u.example.comment.length)?.example.comment ?? [];
    out.push(...comment);
    if (showUsers) out.push(`# used by: ${uses.map((u) => short(u.service.dir)).join(', ')}`);
    if (!withExample.length) {
      const readers = uses.filter((u) => u.hasDefault !== undefined);
      const optional = readers.length && readers.every((u) => u.hasDefault);
      out.push(optional ? '# not in any .env.example; optional, the code has a default' : '# not in any .env.example; read by the code with no default');
    }
    const value = withExample.length ? mostCommon(withExample.map((u) => u.example.value)) : '';
    out.push(`${name}=${value}`);
    for (const u of withExample) {
      if (u.example.value !== value) out.push(`# ${u.service.prefix}__${name}=${u.example.value}`);
    }
    return out.join('\n');
  };

  const shared = [...names].filter(([, uses]) => uses.length > 1);
  const sections = [
    header.join('\n'),
    [
      '# ════════════════════════════════════════════════════════════════════════════',
      '# Used by more than one service',
      '# A commented PREFIX__NAME line shows a service whose .env.example had a',
      '# different value. Uncomment it only if that service really needs its own value.',
      '# ════════════════════════════════════════════════════════════════════════════',
    ].join('\n'),
    ...shared.map(([name, uses]) => render(name, uses, { showUsers: true })),
  ];

  for (const s of services) {
    const own = [...names].filter(([, uses]) => uses.length === 1 && uses[0].service === s);
    if (!own.length) continue;
    sections.push(`# ─── ${s.dir} ${'─'.repeat(Math.max(3, 72 - s.dir.length))}`);
    sections.push(...own.map(([name, uses]) => render(name, uses, { showUsers: false })));
  }
  return `${sections.join('\n\n')}\n`;
}
