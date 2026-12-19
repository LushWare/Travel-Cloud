// The one list of what the monolith runs. Both the bootstrap (src/index.js) and
// the generator (scripts/sync-from-services.mjs) read it.
//
// `port` is the service's well-known microservice port. Inside the monolith
// every service listens on 127.0.0.1 at INTERNAL_PORT_BASE + (port - 3000),
// so the monolith can run next to the microservice stack for side-by-side
// comparison. Only the gateway listens publicly, on PORT (default 3000).
//
// `urlEnv` is the variable other services and the gateway use to reach this
// service. The monolith always overrides it with the internal loopback URL.

export const MODULES = [
  { dir: 'auth-service',           port: 3001, urlEnv: 'AUTH_SERVICE_URL' },
  { dir: 'user-service',           port: 3002, urlEnv: 'USER_SERVICE_URL' },
  { dir: 'package-service',        port: 3003, urlEnv: 'PACKAGE_SERVICE_URL' },
  { dir: 'lead-service',           port: 3004, urlEnv: 'LEAD_SERVICE_URL' },
  { dir: 'booking-service',        port: 3005, urlEnv: 'BOOKING_SERVICE_URL' },
  { dir: 'billing-service',        port: 3006, urlEnv: 'BILLING_SERVICE_URL' },
  { dir: 'career-service',         port: 3007, urlEnv: 'CAREER_SERVICE_URL' },
  { dir: 'notification-service',   port: 3008, urlEnv: 'NOTIFICATION_SERVICE_URL' },
  { dir: 'analytics-service',      port: 3009, urlEnv: 'ANALYTICS_SERVICE_URL' },
  { dir: 'flight-service',         port: 3010, urlEnv: 'FLIGHT_SERVICE_URL' },
  { dir: 'assistant-service',      port: 3011, urlEnv: 'ASSISTANT_SERVICE_URL' },
  { dir: 'voice-service',          port: 3012, urlEnv: 'VOICE_SERVICE_URL' },
  { dir: 'recommendation-service', port: 3013, urlEnv: 'RECOMMENDATION_SERVICE_URL' },
  // Loaded last, so the public port opens after every service has been imported.
  { dir: 'gateway',                port: 3000, public: true },
];

export const DEFAULT_PUBLIC_PORT = 3000;
export const DEFAULT_INTERNAL_PORT_BASE = 4100;

// Variables the monolith owns. Each service's view of `process.env` always returns
// the monolith's value for these, whatever its env file says.
//   - PORT and every `urlEnv` are rewired to the internal topology.
//   - K_SERVICE / CLOUD_RUN_JOB are hidden: the services use them only to mint
//     Cloud Run ID tokens for service-to-service calls, which are loopback
//     calls inside one container here and need no IAM token.
export const HIDDEN_ENV = ['K_SERVICE', 'CLOUD_RUN_JOB'];

// Database variables are read directly by the Prisma engine from the real
// process environment, not through the service's scoped view. The generator
// renames them per service inside each copied schema
// (env("DATABASE_URL") -> env("LEAD__DATABASE_URL")) and the bootstrap fills
// those in from each service's own view.
export const PRISMA_ENV = ['DATABASE_URL', 'DIRECT_URL'];

// Dependencies the monolith's own code needs, whatever the services declare.
export const OWN_DEPENDENCIES = ['dotenv', 'express', 'pino'];

// 'lead-service' -> 'LEAD', 'gateway' -> 'GATEWAY'. Used for scoped overrides
// such as LEAD__OPENAI_MODEL in the real environment.
export const envPrefix = (dir) => dir.replace(/-service$/, '').replace(/-/g, '_').toUpperCase();
