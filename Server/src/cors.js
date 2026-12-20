import cors from 'cors';

// The monolith's public CORS policy. It sits in front of the copied gateway,
// whose own policy ends in `cb(null, true)` and so reflects ANY origin with
// credentials. Here only the frontends named in Server/.env are allowed:
// CLIENT_URL, MANAGEMENT_URL and the optional MONOLITH_CORS_EXTRA_ORIGINS.
// Once this layer has decided, the CORS headers are locked, so nothing
// downstream (the gateway's cors(), a service response) can widen it.

const toOrigin = (value) => {
  try {
    const { origin } = new URL(value.trim());
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
};

/**
 * Work out the allowed origins from CLIENT_URL, MANAGEMENT_URL and the
 * comma-separated MONOLITH_CORS_EXTRA_ORIGINS. Paths and trailing slashes are
 * dropped (`https://example.com/` -> `https://example.com`).
 * There is no built-in fallback, in development either: the local dev
 * frontends come from Server/.env like any other (.env.example sets
 * http://localhost:5173 and http://localhost:5174).
 * Throws on a value that is not a URL, and when none is set.
 */
export function resolveAllowedOrigins(env) {
  const configured = [
    ['CLIENT_URL', env.CLIENT_URL],
    ['MANAGEMENT_URL', env.MANAGEMENT_URL],
    ...String(env.MONOLITH_CORS_EXTRA_ORIGINS || '').split(',').map((v) => ['MONOLITH_CORS_EXTRA_ORIGINS', v]),
  ].filter(([, value]) => value && value.trim());

  const origins = [];
  for (const [name, value] of configured) {
    const origin = toOrigin(value);
    if (!origin) throw new Error(`${name} must be a full URL such as https://app.example.com, got "${value.trim()}"`);
    origins.push(origin);
  }

  if (!origins.length) {
    throw new Error('Set CLIENT_URL and MANAGEMENT_URL in Server/.env: the API accepts cross-origin requests only from those origins');
  }
  return [...new Set(origins)];
}

// After this, the response ignores any attempt to set an Access-Control-* header.
function lockCorsHeaders(res) {
  const setHeader = res.setHeader;
  res.setHeader = function lockedSetHeader(name, value) {
    if (typeof name === 'string' && name.toLowerCase().startsWith('access-control-')) return this;
    return setHeader.call(this, name, value);
  };
}

/** Connect-style middleware enforcing the allow-list. */
export function createCorsGuard(allowedOrigins) {
  const allowed = new Set(allowedOrigins);
  const policy = cors({
    // Same options as the gateway's cors(), with a real allow-list. A request
    // with no Origin header (server-to-server, curl, mobile) needs no CORS
    // headers and is passed through untouched.
    origin: (origin, cb) => cb(null, Boolean(origin) && allowed.has(origin)),
    credentials: true,
  });

  return function corsGuard(req, res, next) {
    policy(req, res, (err) => {
      if (err) return next(err);
      lockCorsHeaders(res);
      return next();
    });
  };
}

/** Wrap the gateway app so every public request passes the guard first. */
export function withCorsGuard(app, allowedOrigins) {
  const guard = createCorsGuard(allowedOrigins);
  return (req, res) => guard(req, res, (err) => {
    if (err) {
      res.statusCode = 500;
      return res.end();
    }
    return app(req, res);
  });
}
