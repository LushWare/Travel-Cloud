const V1 = '/api/v1';
const DASHBOARD_OR_REPORTS = ['view_dashboard', 'view_reports'];
const DASHBOARD_OVERVIEWS = /^\/api\/v1\/analytics\/(leads|packages|billing|users)\/overview\/?$/;

const under = (p, prefix) => p === `${V1}${prefix}` || p.startsWith(`${V1}${prefix}/`);
const isRead = (m) => m === 'GET' || m === 'HEAD';

const LEADS = ['manage_leads'];
const PACKAGES = ['manage_packages'];
const BILLING_READ = ['manage_billing', 'view_billing'];
const USER_ADMIN = ['manage_users', 'manage_sales_reps', 'manage_vendors', 'manage_admins'];

// Package AI/pricing helpers the Leads page itinerary editor also calls.
const SHARED_PACKAGE_ACTIONS = /^\/api\/v1\/packages\/(itinerary-chat|wizard-turn|generate-itinerary-preview|generate-day-preview|generate-days-preview|calculate-price|[^/]+\/increment-bookings|[^/]+\/update-rating)\/?$/;
const PACKAGE_ADMIN_READS = /^\/api\/v1\/packages\/(protected\/all|stats\/all|[^/]+\/preview-ai-content)\/?$/;
// Billing lists, stats and reports: the Billing page itself. Per-lead and
// per-document routes stay open to lead managers for the quotation workflow.
const BILLING_LISTS = /^\/api\/v1\/(billing\/(invoices|quotations|receipts|vouchers|credit-notes|payment-history)(\/(stats|overdue|pdf\/list))?|billing\/(dashboard|export|reports(\/.*)?)|invoices(\/(stats|overdue))?)\/?$/;
const BILLING_PREFIXES = ['/billing', '/invoices', '/payments'];
const LEAD_PREFIXES = ['/leads', '/customized-packages', '/manual-itineraries'];

export const ADMIN_PERMISSION_RULES = [
  // Leads — Flights/Hotels pages read one lead to prefill a search.
  { match: (p, m) => isRead(m) && /^\/api\/v1\/leads\/[^/]+\/?$/.test(p), anyOf: [...LEADS, 'manage_flights', 'manage_hotels'] },
  { match: (p) => LEAD_PREFIXES.some((prefix) => under(p, prefix)), anyOf: LEADS },

  // Packages — the public catalog GETs stay open; editing it needs manage_packages.
  { match: (p) => /^\/api\/v1\/packages\/reprice\/?$/.test(p), anyOf: [...PACKAGES, 'manage_settings'] },
  { match: (p) => SHARED_PACKAGE_ACTIONS.test(p), anyOf: [...PACKAGES, ...LEADS] },
  { match: (p, m) => isRead(m) && PACKAGE_ADMIN_READS.test(p), anyOf: PACKAGES },
  { match: (p, m) => !isRead(m) && under(p, '/packages'), anyOf: PACKAGES },
  { match: (p, m) => !isRead(m) && ['/upload', '/places', '/activities'].some((x) => under(p, x)), anyOf: [...PACKAGES, ...LEADS] },

  // Billing
  { match: (p, m) => isRead(m) && BILLING_LISTS.test(p), anyOf: BILLING_READ },
  { match: (p, m) => isRead(m) && BILLING_PREFIXES.some((x) => under(p, x)), anyOf: [...BILLING_READ, ...LEADS] },
  { match: (p) => BILLING_PREFIXES.some((x) => under(p, x)), anyOf: ['manage_billing', ...LEADS] },

  // Users — user-service narrows further by account type.
  { match: (p) => under(p, '/sales-reps'), anyOf: ['manage_sales_reps'] },
  { match: (p) => under(p, '/vendors'), anyOf: ['manage_vendors'] },
  { match: (p) => /^\/api\/v1\/users\/profile(\/me)?\/?$/.test(p), anyOf: null },
  { match: (p) => under(p, '/users'), anyOf: USER_ADMIN },
  { match: (p, m) => isRead(m) && /^\/api\/v1\/admin\/users\/?$/.test(p), anyOf: [...USER_ADMIN, ...LEADS] },
  { match: (p) => under(p, '/admin/users'), anyOf: USER_ADMIN },

  { match: (p) => DASHBOARD_OVERVIEWS.test(p), method: 'GET', anyOf: DASHBOARD_OR_REPORTS },
  { match: (p) => p === `${V1}/analytics` || p.startsWith(`${V1}/analytics/`), anyOf: ['view_reports'] },
  { match: (p) => p === `${V1}/dashboard` || p.startsWith(`${V1}/dashboard/`), anyOf: DASHBOARD_OR_REPORTS },
  { match: (p) => /^\/api\/v1\/flights\/bookings\/?$/.test(p), method: 'GET', anyOf: ['manage_flights'] },
  { match: (p) => /^\/api\/v1\/hotels\/bookings\/?$/.test(p), method: 'GET', anyOf: ['manage_hotels'] },
  { match: (p) => p === `${V1}/careers` || p.startsWith(`${V1}/careers/`), anyOf: ['manage_careers'] },
  { match: (p) => p === `${V1}/vacancies` || p.startsWith(`${V1}/vacancies/`), anyOf: ['manage_careers'] },
  { match: (p) => p === `${V1}/recommendations` || p.startsWith(`${V1}/recommendations/`), anyOf: ['view_ai_insights'] },
];

export const findAdminPermissionRule = (method, path) =>
  ADMIN_PERMISSION_RULES.find((rule) => rule.match(path, method) && (!rule.method || rule.method === method));

// `getUser(req)` returns the verified JWT payload, or undefined on public routes.
export const createAdminPermissionGate = ({ getUser }) => (req, res, next) => {
  const user = getUser(req);
  if (!user || user.role !== 'admin' || user.isSuperAdmin === true) return next();

  const rule = findAdminPermissionRule(req.method, req.path);
  if (!rule || rule.anyOf === null) return next();

  const granted = Array.isArray(user.permissions) ? user.permissions : [];
  if (rule.anyOf.some((permission) => granted.includes(permission))) return next();

  return res.status(403).json({
    success: false,
    status: 'fail',
    code: 'FORBIDDEN',
    message: "You don't have permission to access this.",
    ...(req.requestId && { requestId: req.requestId }),
  });
};
