import { cloudRunAuthHeader } from '../services/cloudRunAuth.js';
import AppError from '../utils/appError.js';
// Local, trimmed copy of billing-service's org-settings client
// (Services/billing-service/src/config/orgSettings.js) — package-service only
// needs the identity/branding fields the package PDF's header, footer and
// page-1 letterhead render (company name, tagline, logo, address, contact),
// plus supportEmail/whatsappNumber for the trip-planning wizard's
// answer_policy_question fallback (docs/designs/ai-trip-planning-assistant.md),
// not the full billing branding shape (bank details, payment terms, reviews,
// etc.). Duplicated rather than shared: these are independently deployable
// services with no shared workspace.

const USER_SERVICE_URL = globalThis.__monolithEnv["package-service"].USER_SERVICE_URL || 'http://localhost:3002';
const INTERNAL_SERVICE_KEY = globalThis.__monolithEnv["package-service"].INTERNAL_SERVICE_KEY || '';
const CACHE_TTL_MS = 60_000;
const FETCH_TIMEOUT_MS = 3_000;

const FALLBACK = {
  companyName: globalThis.__monolithEnv["package-service"].COMPANY_NAME || 'Travel CRM',
  tagline: globalThis.__monolithEnv["package-service"].COMPANY_TAGLINE || 'Your Travel Partner',
  ratingTagline: globalThis.__monolithEnv["package-service"].QUOTATION_RATING_TAGLINE || 'Rated 4.9  |  10k+ Travellers  |  30+ Destinations',
  logoUrl: globalThis.__monolithEnv["package-service"].COMPANY_LOGO || '',
  companyAddress: globalThis.__monolithEnv["package-service"].COMPANY_ADDRESS || '',
  contactPhone: globalThis.__monolithEnv["package-service"].COMPANY_PHONE || '',
  contactEmail: globalThis.__monolithEnv["package-service"].COMPANY_EMAIL || '',
  website: globalThis.__monolithEnv["package-service"].COMPANY_WEBSITE || '',
  theme: {
    ink: globalThis.__monolithEnv["package-service"].BRAND_INK || '#1F2937',
    muted: globalThis.__monolithEnv["package-service"].BRAND_MUTED || '#64748B',
    brand: globalThis.__monolithEnv["package-service"].BRAND_ACCENT || '#F5A623',
    brandDark: globalThis.__monolithEnv["package-service"].BRAND_ACCENT_DARK || '#D98A0B',
    slate200: '#E2E8F0',
    white: '#FFFFFF',
  },
  supportEmail: globalThis.__monolithEnv["package-service"].COMPANY_SUPPORT_EMAIL || '',
  whatsappNumber: globalThis.__monolithEnv["package-service"].COMPANY_WHATSAPP_NUMBER || '',
};

let cache = null; // { value, expiresAt }
let pricingCache = null; // { value, expiresAt }

async function fetchFromUserService(fetchImpl) {
  const res = await fetchImpl(`${USER_SERVICE_URL}/api/v1/admin/internal/organization-settings`, {
    headers: { 'x-internal-token': INTERNAL_SERVICE_KEY, ...(await cloudRunAuthHeader(USER_SERVICE_URL)) },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`user-service returned ${res.status}`);
  const body = await res.json();
  return body.data.settings;
}

/**
 * Org branding for the PDF header/footer/letterhead, cached for
 * CACHE_TTL_MS. Falls back to env-var/static defaults when user-service
 * can't be reached and there's no usable cache — never throws, so a
 * branding lookup never blocks PDF generation.
 */
export async function getOrgSettings({ fetchImpl = fetch } = {}) {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return cache.value;
  try {
    const settings = await fetchFromUserService(fetchImpl);
    const value = {
      companyName: settings.companyName || FALLBACK.companyName,
      tagline: settings.tagline || FALLBACK.tagline,
      ratingTagline: settings.ratingTagline || FALLBACK.ratingTagline,
      logoUrl: settings.logoUrl || FALLBACK.logoUrl,
      companyAddress: settings.companyAddress || FALLBACK.companyAddress,
      contactPhone: settings.contactPhone || FALLBACK.contactPhone,
      contactEmail: settings.contactEmail || FALLBACK.contactEmail,
      website: settings.website || FALLBACK.website,
      theme: {
        ink: settings.themeInk || FALLBACK.theme.ink,
        muted: settings.themeMuted || FALLBACK.theme.muted,
        brand: settings.themeAccent || FALLBACK.theme.brand,
        brandDark: settings.themeAccentDark || FALLBACK.theme.brandDark,
        slate200: '#E2E8F0',
        white: '#FFFFFF',
      },
      supportEmail: settings.supportEmail || FALLBACK.supportEmail,
      whatsappNumber: settings.whatsappNumber || FALLBACK.whatsappNumber,
    };
    cache = { value, expiresAt: now + CACHE_TTL_MS };
    return value;
  } catch {
    if (cache) return cache.value;
    return FALLBACK;
  }
}

export const PRICING_SETTINGS_UNAVAILABLE = 'Pricing settings could not be loaded. Please try again in a moment.';

/**
 * The agency's Settings pricing ({} when none saved yet). Prices are never
 * invented: when user-service can't be reached and nothing was read recently,
 * this throws (503) instead. `fresh` skips the cache — a reprice right after
 * an admin edit must see it.
 */
export async function getPricingDefaults({ fetchImpl = fetch, fresh = false } = {}) {
  const now = Date.now();
  if (!fresh && pricingCache && pricingCache.expiresAt > now) return pricingCache.value;
  try {
    const settings = await fetchFromUserService(fetchImpl);
    const value = settings?.pricingDefaults && typeof settings.pricingDefaults === 'object' ? settings.pricingDefaults : {};
    pricingCache = { value, expiresAt: now + CACHE_TTL_MS };
    return value;
  } catch {
    if (pricingCache && !fresh) return pricingCache.value;
    throw new AppError(PRICING_SETTINGS_UNAVAILABLE, 503);
  }
}

/** Test-only: clear the module-level cache between test cases. */
export function _resetCache() {
  cache = null;
  pricingCache = null;
}
