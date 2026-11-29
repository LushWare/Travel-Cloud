export const FRESH_MS = 30_000;
export const STALE_MS = 10 * 60_000;
const MAX_ENTRIES = 300;
const WARM_URL_LIMIT = 10;
const WARM_CONCURRENCY = 4;
const WARM_KEY_PREFIX = 'mgmt.warmUrls.';

const entries = new Map(); 
const inflight = new Map(); 
let generation = 0;
let ownerToken = null;
let enabled = import.meta.env.MODE !== 'test';

export function setApiCacheEnabled(value) {
  enabled = Boolean(value);
  clearApiCache();
}

function readToken() {
  try {
    return localStorage.getItem('token') || sessionStorage.getItem('token') || null;
  } catch {
    return null;
  }
}

function readUserId() {
  try {
    const raw = localStorage.getItem('user') || sessionStorage.getItem('user');
    const user = raw ? JSON.parse(raw) : null;
    return user?.id || user?._id || null;
  } catch {
    return null;
  }
}

function clone(value) {
  if (value === null || typeof value !== 'object') return value;
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value));
  }
}

function syncOwner() {
  const token = readToken();
  if (token !== ownerToken) {
    entries.clear();
    inflight.clear();
    generation += 1;
    ownerToken = token;
  }
  return token;
}

function store(key, data) {
  entries.delete(key);
  entries.set(key, { data, time: Date.now() });
  while (entries.size > MAX_ENTRIES) {
    entries.delete(entries.keys().next().value);
  }
}

// ------------------------------------------------------------ change events

const listeners = new Set();

/**
 * Called with the request URL whenever a background refresh brings back data
 * that differs from what was cached, so a page can re-read and show it.
 * @param {(key: string) => void} listener
 * @returns {() => void} unsubscribe
 */
export function subscribeApiCache(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notifyChanged(key) {
  for (const listener of listeners) {
    try {
      listener(key);
    } catch {
      // One broken listener must not stop the others.
    }
  }
}

function sameData(a, b) {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function load(key, fetcher) {
  const existing = inflight.get(key);
  if (existing) return existing;
  const startedAt = generation;
  const promise = fetcher().then(
    (data) => {
      if (inflight.get(key) === promise) inflight.delete(key);
      if (startedAt === generation) {
        const previous = entries.get(key);
        store(key, data);
        if (previous && !sameData(previous.data, data)) notifyChanged(key);
      }
      return data;
    },
    (error) => {
      if (inflight.get(key) === promise) inflight.delete(key);
      throw error;
    },
  );
  inflight.set(key, promise);
  return promise;
}

/**
 * Resolve a GET through the cache.
 * @param {string} key full request URL
 * @param {() => Promise<any>} fetcher performs the real request
 * @param {{ remember?: boolean }} [options] remember=true records the URL for login warm-up
 */
export async function cachedGet(key, fetcher, { remember = false } = {}) {
  if (!enabled || !syncOwner()) return fetcher();
  if (remember) rememberWarmUrl(key);

  const entry = entries.get(key);
  const age = entry ? Date.now() - entry.time : Infinity;
  if (entry && age < STALE_MS) {
    if (age >= FRESH_MS) {
      load(key, fetcher).catch(() => {
        // Keep showing the cached copy; the next visit retries.
      });
    }
    return clone(entry.data);
  }
  return clone(await load(key, fetcher));
}

function pathOf(key) {
  try {
    return new URL(key, 'http://local').pathname;
  } catch {
    return key;
  }
}

/**
 * Drop cached responses. With no argument everything goes (call after any
 * write). With paths — e.g. a page's Refresh button — only entries whose URL
 * path contains one of them, so other pages stay instant.
 * @param {string[]} [paths]
 */
export function invalidateApiCache(paths) {
  generation += 1;
  if (!paths || paths.length === 0) {
    entries.clear();
    inflight.clear();
    return;
  }
  const matches = (key) => paths.some((path) => pathOf(key).includes(path));
  for (const key of [...entries.keys()]) if (matches(key)) entries.delete(key);
  for (const key of [...inflight.keys()]) if (matches(key)) inflight.delete(key);
}

/** Drop everything including the owner, e.g. on logout. */
export function clearApiCache() {
  invalidateApiCache();
  ownerToken = null;
}

// Logout (or a different login) in another browser tab changes the stored
// token; drop this tab's cached data at once rather than on its next request.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key === 'token') {
      if (readToken() !== ownerToken) clearApiCache();
    }
  });
}

// ---------------------------------------------------------------- warm-up

const SENSITIVE_PARAMS = /(^|[?&])(query|q|search|searchTerm|ids|email|phone)=/i;
const ID_SEGMENT = /\/([0-9a-f]{24}|[0-9a-f-]{32,36}|c[a-z0-9]{20,}|\d+)(\/|\?|$)/i;

/** A URL is worth remembering only if it holds no search text or record id. */
export function isRememberableUrl(url) {
  return !SENSITIVE_PARAMS.test(url) && !ID_SEGMENT.test(url);
}

function warmKey() {
  const userId = readUserId();
  return userId ? `${WARM_KEY_PREFIX}${userId}` : null;
}

function readWarmUrls() {
  const key = warmKey();
  if (!key) return [];
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(list) ? list.filter((url) => typeof url === 'string') : [];
  } catch {
    return [];
  }
}

function rememberWarmUrl(url) {
  if (!isRememberableUrl(url)) return;
  const key = warmKey();
  if (!key) return;
  const list = readWarmUrls();
  if (list[0] === url) return;
  const next = [url, ...list.filter((item) => item !== url)].slice(0, WARM_URL_LIMIT);
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Storage full or blocked: warm-up is a convenience only.
  }
}

/** Remembered warm-up URLs for the signed-in user, most recent first. */
export function getWarmUrls() {
  return readWarmUrls();
}

/**
 * Prefetch the user's usual pages into the cache. Failures are ignored —
 * the page will simply fetch on its own when opened.
 * @param {(url: string) => Promise<any>} fetchUrl
 */
export async function warmApiCache(fetchUrl) {
  if (!enabled || !syncOwner()) return;
  const queue = readWarmUrls();
  const worker = async () => {
    while (queue.length > 0) {
      const url = queue.shift();
      if (entries.has(url)) continue;
      try {
        await load(url, () => fetchUrl(url));
      } catch {
        // ignore
      }
    }
  };
  await Promise.all(Array.from({ length: WARM_CONCURRENCY }, worker));
}
