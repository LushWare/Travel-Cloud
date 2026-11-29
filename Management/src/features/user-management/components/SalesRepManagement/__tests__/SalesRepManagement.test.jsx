import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const {
  mockGetAllSalesReps, mockDeleteSalesRep, mockGetOnlineStatus, mockGetSalesRepStats,
} = vi.hoisted(() => ({
  mockGetAllSalesReps: vi.fn(),
  mockDeleteSalesRep: vi.fn(),
  mockGetOnlineStatus: vi.fn(),
  mockGetSalesRepStats: vi.fn(),
}));

vi.mock('../../../../../services/salesRep.service', () => ({
  default: {
    getAllSalesReps: mockGetAllSalesReps,
    deleteSalesRep: mockDeleteSalesRep,
    getOnlineStatus: mockGetOnlineStatus,
    getSalesRepStats: mockGetSalesRepStats,
    resetSalesRepPassword: vi.fn(),
    updateSalesRep: vi.fn(),
    createSalesRep: vi.fn(),
  },
}));

vi.mock('@/lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import SalesRepManagement from '../SalesRepManagement';

const REP_ID = 'a0000000-0000-4000-8000-000000000002';

beforeEach(() => {
  mockGetAllSalesReps.mockReset();
  mockDeleteSalesRep.mockReset();
  mockGetOnlineStatus.mockResolvedValue({ status: 'success', data: { onlineStatus: {} } });
  mockGetSalesRepStats.mockResolvedValue({ status: 'success', data: { total: 1, active: 1, totalLeads: 0, totalEarnings: 0, avgConversion: 0 } });
});

describe('SalesRepManagement', () => {
  it('filters active reps and clears the search and status filters', async () => {
    mockGetAllSalesReps.mockResolvedValue({
      status: 'success',
      data: [],
      pagination: { total: 0, page: 1, limit: 10, pages: 1 },
    });
    const user = userEvent.setup();
    render(<SalesRepManagement />);

    await waitFor(() => expect(mockGetAllSalesReps).toHaveBeenCalled());
    mockGetAllSalesReps.mockClear();

    await user.selectOptions(screen.getByLabelText('Active status'), 'active');

    await waitFor(() => expect(mockGetAllSalesReps).toHaveBeenCalled());
    expect(mockGetAllSalesReps.mock.calls.at(-1)[0].isActive).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    await waitFor(() => expect(mockGetAllSalesReps.mock.calls.at(-1)[0]).not.toHaveProperty('isActive'));
    expect(screen.getByLabelText('Active status')).toHaveValue('all');
  });

  it('opens the Add Sales Rep dialog at the wider size', async () => {
    mockGetAllSalesReps.mockResolvedValue({
      status: 'success',
      data: [],
      pagination: { total: 0, page: 1, limit: 10, pages: 1 },
    });
    const user = userEvent.setup();
    render(<SalesRepManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Sales Rep/ }));

    expect(await screen.findByRole('dialog', { name: 'Add New Sales Representative' })).toHaveClass('sm:max-w-4xl');
  });

  it('renders the list from the real flat-array backend contract (regression: list previously stayed empty)', async () => {
    mockGetAllSalesReps.mockResolvedValue({
      status: 'success',
      data: [{ id: REP_ID, name: 'Priya Nair', email: 'priya@test.com', isActive: true, isEmailVerified: true }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });

    render(<SalesRepManagement />);

    await waitFor(() => expect(screen.getByText('Priya Nair')).toBeInTheDocument());
  });

  it('sends the real id when deleting a sales rep', async () => {
    mockGetAllSalesReps.mockResolvedValue({
      status: 'success',
      data: [{ id: REP_ID, name: 'Priya Nair', email: 'priya@test.com', isActive: true, isEmailVerified: true }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });
    mockDeleteSalesRep.mockResolvedValue({ status: 'success' });

    const user = userEvent.setup();
    render(<SalesRepManagement />);

    await waitFor(() => expect(screen.getByText('Priya Nair')).toBeInTheDocument());

    await user.click(screen.getByTitle('Delete'));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Sales Representative' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mockDeleteSalesRep).toHaveBeenCalledWith(REP_ID));
  });
});
