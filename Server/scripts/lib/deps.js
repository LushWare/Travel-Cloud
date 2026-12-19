// Merge the dependencies of every copied service into one package.json.
//
// Ranges that share a major version (or, for 0.x, a minor) are compatible:
// the highest one is kept. When services need different majors, the version
// most of them use keeps the real package name and each other major is
// installed under an alias (`zod-v3` -> `npm:zod@^3.23.0`). The generator
// rewrites those services' imports to the alias, so each service runs the
// major it was written against.

const SEMVER = /^([\^~]?)(\d+)\.(\d+)\.(\d+)(?:[-+][\w.-]+)?$/;

export function parseRange(range) {
  const m = SEMVER.exec(range);
  if (!m) return null;
  return { op: m[1], major: Number(m[2]), minor: Number(m[3]), patch: Number(m[4]) };
}

const compatKey = (v) => (v.major === 0 ? `0.${v.minor}` : String(v.major));
const compare = (a, b) => a.major - b.major || a.minor - b.minor || a.patch - b.patch;

export const aliasName = (name, key) => `${name}-v${key.replace('.', '_')}`;

/**
 * @param consumers [{ id, dependencies: { name: range } }] in a stable order
 * @returns {{ dependencies, rewrites: { [id]: { [name]: alias } }, warnings: string[] }}
 */
export function mergeDependencies(consumers) {
  const byName = new Map(); // name -> Map(key -> { best, parsed, users: [] })
  const warnings = [];

  for (const { id, dependencies = {} } of consumers) {
    for (const [name, range] of Object.entries(dependencies)) {
      const parsed = parseRange(range);
      if (!parsed) throw new Error(`${id}: unsupported version range for ${name}: "${range}"`);
      const key = compatKey(parsed);
      if (!byName.has(name)) byName.set(name, new Map());
      const groups = byName.get(name);
      if (!groups.has(key)) groups.set(key, { best: range, parsed, users: [], ranges: new Set() });
      const group = groups.get(key);
      group.users.push(id);
      group.ranges.add(range);
      if (compare(parsed, group.parsed) > 0) Object.assign(group, { best: range, parsed });
    }
  }

  const dependencies = {};
  const rewrites = {};
  for (const [name, groups] of [...byName].sort(([a], [b]) => a.localeCompare(b))) {
    const ordered = [...groups.entries()].sort(([, a], [, b]) =>
      b.users.length - a.users.length || compare(b.parsed, a.parsed));
    const [[, primary], ...others] = ordered;
    dependencies[name] = primary.best;

    for (const group of groups.values()) {
      const pinned = [...group.ranges].filter((r) => parseRange(r).op === '' && r !== group.best);
      if (pinned.length) warnings.push(`${name}: exact pin ${pinned.join(', ')} widened to ${group.best}`);
    }

    for (const [key, group] of others) {
      const alias = aliasName(name, key);
      dependencies[alias] = `npm:${name}@${group.best}`;
      for (const id of group.users) (rewrites[id] ??= {})[name] = alias;
    }
  }

  return { dependencies, rewrites, warnings };
}
