import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const { mockGetBillingOverview } = vi.hoisted(() => ({ mockGetBillingOverview: vi.fn() }));

vi.mock('../../../../../services/api.js', () => ({
  analyticsAPI: { getBillingOverview: mockGetBillingOverview },
}));

vi.mock('@/lib/toast', () => ({ default: { loading: vi.fn(), dismiss: vi.fn(), success: vi.fn(), error: vi.fn() } }));

import BillingAnalytics from '../BillingAnalytics.tsx';
import { formatInvoiceTypeName } from '../invoiceTypeLabel';
import { formatCurrency } from '@/utils/currency';

const fixture = {
  success: true,
  data: {
    stats: { totalRevenue: 50000, totalOutstanding: 12000, totalPotentialRevenue: 8000, pendingInvoices: 6 },
    revenueTrend: [{ label: 'Jul 2026', revenue: 20000, target: 18000 }, { label: 'Aug 2026', revenue: 50000, target: 20000 }],
    outstandingTrend: [{ label: 'Aug 2026', outstanding: 12000, potentialRevenue: 8000 }],
    paymentStatusDistribution: [
      { name: 'Paid', status: 'paid', totalAmount: 50000.12 },
      { name: 'Cancelled', status: 'cancelled', totalAmount: 6933.14 },
    ],
    invoiceCategoryBreakdown: [{ name: 'Invoice', revenue: 50000, invoices: 6 }],
  },
};

beforeEach(() => vi.clearAllMocks());

describe('BillingAnalytics', () => {
  it('shows the shared loading state while analytics are being fetched', () => {
    mockGetBillingOverview.mockImplementation(() => new Promise(() => {}));
    render(<BillingAnalytics />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading billing analytics...');
  });

  it('renders totalOutstanding and pendingInvoices distinctly from totalRevenue', async () => {
    mockGetBillingOverview.mockResolvedValue(fixture);
    render(<BillingAnalytics />);

    await waitFor(() => expect(screen.getAllByText(/\$?12(\.\d+)?K/i).length).toBeGreaterThan(0));
    expect(screen.getAllByText('6').length).toBeGreaterThan(0);
    expect(screen.getByText(formatCurrency(56933.26, { minimumFractionDigits: 2 }))).toBeInTheDocument();
  });

  it('shows a large payment total with currency outside the donut', async () => {
    mockGetBillingOverview.mockResolvedValue({
      ...fixture,
      data: {
        ...fixture.data,
        paymentStatusDistribution: [
          { name: 'Paid', status: 'paid', totalAmount: 209486.65 },
        ],
      },
    });
    render(<BillingAnalytics />);

    const formattedTotal = formatCurrency(209486.65, { minimumFractionDigits: 2 });
    const total = await screen.findByText(formattedTotal);
    expect(total.parentElement).toHaveTextContent(`Total${formattedTotal}`);
    expect(total.parentElement).not.toHaveClass('absolute');
  });

  it('displays stored invoice type values as readable labels', () => {
    expect(formatInvoiceTypeName('tax-invoice')).toBe('Tax Invoice');
    expect(formatInvoiceTypeName('commercial_invoice')).toBe('Commercial Invoice');
    expect(formatInvoiceTypeName('proforma')).toBe('Proforma');
  });

  it('shows "No data available" for revenue trend when the response has no history', async () => {
    mockGetBillingOverview.mockResolvedValue({
      success: true,
      data: { stats: { totalRevenue: 0, totalOutstanding: 0, totalPotentialRevenue: 0, pendingInvoices: 0 }, revenueTrend: [], outstandingTrend: [], paymentStatusDistribution: [], invoiceCategoryBreakdown: [] },
    });
    render(<BillingAnalytics />);

    await waitFor(() => expect(screen.getByText(/no revenue data available/i)).toBeInTheDocument());
    expect(screen.getByText(/no payment status data available/i)).toBeInTheDocument();
    expect(screen.getByText(/no invoice data available/i)).toBeInTheDocument();
  });
});
