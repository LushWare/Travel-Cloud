import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockFindFirst, mockCreate, mockUpdate } = vi.hoisted(() => ({
  mockFindFirst: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
}));

vi.mock('../../db/client.js', () => ({
  default: {
    organizationSettings: {
      findFirst: mockFindFirst,
      create: mockCreate,
      update: mockUpdate,
    },
  },
}));

import {
  getSettings, updateSettings, getInternalOrganizationSettings, getInternalAiSettings,
  getOrganizationBranding, getPricingDefaults,
} from '../admin.controller.js';

function buildReqRes({ body = {}, user = { id: 'user-1', role: 'admin' } } = {}) {
  const req = { body, user };
  const res = { json: vi.fn(), status: vi.fn().mockReturnThis() };
  const next = vi.fn();
  return { req, res, next };
}

beforeEach(() => {
  mockFindFirst.mockReset();
  mockCreate.mockReset();
  mockUpdate.mockReset();
});

describe('getSettings', () => {
  it('returns full settings to a super admin', async () => {
    mockFindFirst.mockResolvedValue({ id: 'org-1', companyName: 'Lush Travel' });
    const { req, res, next } = buildReqRes({ user: { id: 'root-1', role: 'superAdmin', isSuperAdmin: true } });

    await getSettings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: { settings: { id: 'org-1', companyName: 'Lush Travel' } },
    });
  });

  it('returns only the AI setting to an admin with manage_ai_settings', async () => {
    mockFindFirst.mockResolvedValue({ id: 'org-1', companyName: 'Lush Travel', aiEnabled: false });
    const { req, res, next } = buildReqRes({ user: { id: 'admin-1', role: 'admin', permissions: ['manage_ai_settings'] } });

    await getSettings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ status: 'success', data: { settings: { aiEnabled: false } } });
  });

  it('returns full settings to an admin with manage_settings', async () => {
    mockFindFirst.mockResolvedValue({ id: 'org-1', companyName: 'Lush Travel', aiEnabled: true });
    const { req, res, next } = buildReqRes({ user: { id: 'admin-7', role: 'admin', permissions: ['manage_settings'] } });

    await getSettings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: { settings: { id: 'org-1', companyName: 'Lush Travel', aiEnabled: true } },
    });
  });

  it('denies settings access to an admin without manage_ai_settings', async () => {
    const { req, res, next } = buildReqRes();

    await getSettings(req, res, next);

    expect(mockFindFirst).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });
});

describe('getPricingDefaults', () => {
  it('returns the saved pricing defaults with the agency currency', async () => {
    const pricingDefaults = { mealPrices: { breakfast: 8, lunch: 15, dinner: 20 } };
    mockFindFirst.mockResolvedValue({ id: 'org-1', pricingDefaults, defaultCurrency: 'USD', bankAccountNumber: '123' });
    const { req, res, next } = buildReqRes({ user: { id: 'rep-1', role: 'salesRep' } });

    await getPricingDefaults(req, res, next);

    expect(res.json).toHaveBeenCalledWith({ status: 'success', data: { pricingDefaults, currency: 'USD' } });
  });

  it('returns empty defaults when none were saved', async () => {
    mockFindFirst.mockResolvedValue({ id: 'org-1', pricingDefaults: null, defaultCurrency: 'USD' });
    const { req, res, next } = buildReqRes();

    await getPricingDefaults(req, res, next);

    expect(res.json.mock.calls[0][0].data.pricingDefaults).toEqual({});
  });
});

describe('updateSettings', () => {
  it('rejects an unrecognized field with a 400 AppError instead of touching the DB', async () => {
    const { req, res, next } = buildReqRes({
      body: { notARealField: true },
      user: { id: 'root-1', role: 'superAdmin', isSuperAdmin: true },
    });

    await updateSettings(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('rejects an invalid contact email with a 400 AppError', async () => {
    const { req, res, next } = buildReqRes({
      body: { contactEmail: 'not-an-email' },
      user: { id: 'root-1', role: 'superAdmin', isSuperAdmin: true },
    });

    await updateSettings(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('persists a valid partial update and stamps updatedById from the acting admin', async () => {
    mockFindFirst.mockResolvedValue({ id: 'org-1' });
    mockUpdate.mockResolvedValue({ id: 'org-1', companyName: 'Lush Travel' });
    const { req, res, next } = buildReqRes({
      body: { companyName: 'Lush Travel' },
      user: { id: 'root-42', role: 'superAdmin', isSuperAdmin: true },
    });

    await updateSettings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'org-1' },
      data: { companyName: 'Lush Travel', updatedById: 'root-42' },
    });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      status: 'success',
      data: { settings: { id: 'org-1', companyName: 'Lush Travel' } },
    }));
  });

  it('lets an AI-settings admin update only the AI switch', async () => {
    mockFindFirst.mockResolvedValue({ id: 'org-1' });
    mockUpdate.mockResolvedValue({ id: 'org-1', aiEnabled: false });
    const { req, res, next } = buildReqRes({
      body: { aiEnabled: false },
      user: { id: 'admin-42', role: 'admin', permissions: ['manage_ai_settings'] },
    });

    await updateSettings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'org-1' },
      data: { aiEnabled: false, updatedById: 'admin-42' },
    });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      data: { settings: { aiEnabled: false } },
    }));
  });

  it('prevents an AI-settings admin from editing other organization settings', async () => {
    const { req, res, next } = buildReqRes({
      body: { aiEnabled: false, companyName: 'Changed' },
      user: { id: 'admin-42', role: 'admin', permissions: ['manage_ai_settings'] },
    });

    await updateSettings(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('lets a settings admin update the company name', async () => {
    mockFindFirst.mockResolvedValue({ id: 'org-1' });
    mockUpdate.mockResolvedValue({ id: 'org-1', companyName: 'Lush Travel' });
    const { req, res, next } = buildReqRes({
      body: { companyName: 'Lush Travel' },
      user: { id: 'admin-7', role: 'admin', permissions: ['manage_settings'] },
    });

    await updateSettings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'org-1' },
      data: { companyName: 'Lush Travel', updatedById: 'admin-7' },
    });
  });

  it('prevents a settings admin without AI access from switching AI off', async () => {
    const { req, res, next } = buildReqRes({
      body: { aiEnabled: false },
      user: { id: 'admin-7', role: 'admin', permissions: ['manage_settings'] },
    });

    await updateSettings(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it('lets an admin with both settings permissions change the AI switch and company name together', async () => {
    mockFindFirst.mockResolvedValue({ id: 'org-1' });
    mockUpdate.mockResolvedValue({ id: 'org-1', aiEnabled: true, companyName: 'Lush' });
    const { req, res, next } = buildReqRes({
      body: { aiEnabled: true, companyName: 'Lush' },
      user: { id: 'admin-8', role: 'admin', permissions: ['manage_settings', 'manage_ai_settings'] },
    });

    await updateSettings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'org-1' },
      data: { aiEnabled: true, companyName: 'Lush', updatedById: 'admin-8' },
    });
  });

  it('ignores manage_settings held by a sales rep', async () => {
    const { req, res, next } = buildReqRes({
      body: { companyName: 'Changed' },
      user: { id: 'rep-1', role: 'salesRep', permissions: ['manage_settings'] },
    });

    await updateSettings(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });
});

describe('getInternalOrganizationSettings', () => {
  it('returns the full settings row, including bank fields, for a trusted internal caller', async () => {
    mockFindFirst.mockResolvedValue({ id: 'org-1', bankAccountNumber: '999999' });
    const { req, res, next } = buildReqRes();

    await getInternalOrganizationSettings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: { settings: { id: 'org-1', bankAccountNumber: '999999' } },
    });
  });
});

describe('getInternalAiSettings', () => {
  it('returns only the AI enablement flag to the gateway', async () => {
    mockFindFirst.mockResolvedValue({ id: 'org-1', aiEnabled: false, bankAccountNumber: 'private' });
    const { req, res, next } = buildReqRes();

    await getInternalAiSettings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ status: 'success', data: { aiEnabled: false } });
  });
});

describe('getOrganizationBranding', () => {
  it('returns only the display-safe subset, not bank details or quotation config', async () => {
    mockFindFirst.mockResolvedValue({
      id: 'org-1',
      companyName: 'Lush Travel',
      companyShortName: 'LT',
      tagline: 'Journeys, curated',
      logoUrl: 'https://cdn.test/logo.png',
      invoicePaymentTerms: 'A non-refundable deposit is required.',
      invoicePaymentInstructions: 'Share the payment screenshot after transfer.',
      bankAccountNumber: '999999',
      defaultTaxRate: '7.5',
    });
    const { req, res, next } = buildReqRes({ user: { id: 'rep-1', role: 'salesRep' } });

    await getOrganizationBranding(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: {
        branding: {
          companyName: 'Lush Travel',
          companyShortName: 'LT',
          tagline: 'Journeys, curated',
          logoUrl: 'https://cdn.test/logo.png',
          invoicePaymentTerms: 'A non-refundable deposit is required.',
          invoicePaymentInstructions: 'Share the payment screenshot after transfer.',
        },
      },
    });
  });

  it('does not vary its response by the caller\'s role', async () => {
    // The role gate for this route lives in admin.routes.js's registration
    // order (before the requireAuth+authorize block), not in this
    // controller — it never inspects req.user beyond req.user existing.
    mockFindFirst.mockResolvedValue({ id: 'org-1', companyName: 'Lush Travel' });
    const { req, res, next } = buildReqRes({ user: { id: 'rep-1', role: 'salesRep' } });

    await getOrganizationBranding(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
  });
});
