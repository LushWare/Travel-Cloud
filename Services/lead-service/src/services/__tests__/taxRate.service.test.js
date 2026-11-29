import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../config/pricingDefaults.js', () => ({
  getLinePricing: vi.fn(),
}));

const { getLinePricing } = await import('../../config/pricingDefaults.js');
const { parseTaxRate, resolveTaxRate } = await import('../taxRate.service.js');

describe('parseTaxRate', () => {
  it('accepts a percentage string', () => {
    expect(parseTaxRate('8')).toBe(8);
  });

  it('keeps 0 for a tax-exempt customer', () => {
    expect(parseTaxRate(0)).toBe(0);
  });

  it('rounds to two decimals', () => {
    expect(parseTaxRate('7.505')).toBe(7.51);
  });

  it('treats an empty field as not set', () => {
    expect(parseTaxRate('')).toBeNull();
  });

  it('treats undefined as not set', () => {
    expect(parseTaxRate(undefined)).toBeNull();
  });

  it('treats a rate above 100% as not set', () => {
    expect(parseTaxRate(120)).toBeNull();
  });

  it('treats a negative rate as not set', () => {
    expect(parseTaxRate(-1)).toBeNull();
  });

  it('treats non-numeric text as not set', () => {
    expect(parseTaxRate('abc')).toBeNull();
  });
});

describe('resolveTaxRate', () => {
  beforeEach(() => {
    getLinePricing.mockReset();
    getLinePricing.mockResolvedValue({ taxRate: 18 });
  });

  it("uses the package's own rate when a rep set one", async () => {
    expect(await resolveTaxRate({ taxRate: 5 })).toBe(5);
  });

  it('keeps an own rate of 0 instead of falling back to Settings', async () => {
    expect(await resolveTaxRate({ taxRate: 0 })).toBe(0);
  });

  it('does not read Settings when the package has its own rate', async () => {
    await resolveTaxRate({ taxRate: 5 });
    expect(getLinePricing).not.toHaveBeenCalled();
  });

  it('follows Settings when the package has no rate of its own', async () => {
    getLinePricing.mockResolvedValue({ taxRate: 12.5 });
    expect(await resolveTaxRate({ taxRate: null })).toBe(12.5);
  });

  it('follows Settings when no pricing is given', async () => {
    expect(await resolveTaxRate(undefined)).toBe(18);
  });

  it('reads a Prisma Decimal string own rate as a number', async () => {
    expect(await resolveTaxRate({ taxRate: '7.50' })).toBe(7.5);
  });

  it('charges no tax when neither the package nor Settings has a rate', async () => {
    getLinePricing.mockResolvedValue({ taxRate: undefined });
    expect(await resolveTaxRate({ taxRate: null })).toBe(0);
  });
});
