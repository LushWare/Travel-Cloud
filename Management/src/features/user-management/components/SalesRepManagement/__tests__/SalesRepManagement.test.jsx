import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const {
  mockGetAllSalesReps, mockDeleteSalesRep, mockCreateSalesRep, mockGetOnlineStatus, mockGetSalesRepStats, mockToastError, mockToast,
} = vi.hoisted(() => {
  const toast = vi.fn();
  const toastError = vi.fn();
  toast.success = vi.fn();
  toast.error = toastError;

  return {
    mockGetAllSalesReps: vi.fn(),
    mockDeleteSalesRep: vi.fn(),
    mockCreateSalesRep: vi.fn(),
    mockGetOnlineStatus: vi.fn(),
    mockGetSalesRepStats: vi.fn(),
    mockToastError: toastError,
    mockToast: toast,
  };
});

vi.mock('../../../../../services/salesRep.service', () => ({
  default: {
    getAllSalesReps: mockGetAllSalesReps,
    deleteSalesRep: mockDeleteSalesRep,
    createSalesRep: mockCreateSalesRep,
    getOnlineStatus: mockGetOnlineStatus,
    getSalesRepStats: mockGetSalesRepStats,
    resetSalesRepPassword: vi.fn(),
    updateSalesRep: vi.fn(),
  },
}));

vi.mock('@/lib/toast', () => ({
  toast: mockToast,
}));

import SalesRepManagement from '../SalesRepManagement';

const REP_ID = 'a0000000-0000-4000-8000-000000000002';

beforeEach(() => {
  mockGetAllSalesReps.mockReset();
  mockDeleteSalesRep.mockReset();
  mockCreateSalesRep.mockReset();
  mockToastError.mockReset();
  mockToast.mockReset();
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

  it('debounces sales rep search without hiding the current rows', async () => {
    mockGetAllSalesReps.mockResolvedValue({
      status: 'success',
      data: [{ id: REP_ID, name: 'Priya Nair', email: 'priya@test.com', isActive: true }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });
    const user = userEvent.setup();
    render(<SalesRepManagement />);

    await screen.findByText('Priya Nair');
    mockGetAllSalesReps.mockClear();
    mockGetAllSalesReps.mockReturnValue(new Promise(() => {}));
    await user.type(screen.getByPlaceholderText('Search by name or email...'), 'priya');

    await waitFor(() => expect(mockGetAllSalesReps).toHaveBeenCalledTimes(1));
    expect(mockGetAllSalesReps).toHaveBeenCalledWith(expect.objectContaining({ search: 'priya', page: 1 }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Priya Nair')).toBeInTheDocument();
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

  it('shows a toast when required sales rep fields are missing', async () => {
    mockGetAllSalesReps.mockResolvedValue({ status: 'success', data: [], pagination: { total: 0 } });
    const user = userEvent.setup();
    render(<SalesRepManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Sales Rep/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Add New Sales Representative' });
    await user.click(within(dialog).getByRole('button', { name: 'Create & Send Invitation' }));

    expect(mockToastError).toHaveBeenCalledWith('Please fill in all required fields');
  });

  it('creates a sales rep using only fields accepted by the API', async () => {
    mockGetAllSalesReps.mockResolvedValue({ status: 'success', data: [], pagination: { total: 0 } });
    mockCreateSalesRep.mockResolvedValue({ status: 'success', data: { salesRep: { id: REP_ID }, invitationSent: true } });
    const user = userEvent.setup();
    render(<SalesRepManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Sales Rep/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Add New Sales Representative' });
    await user.type(within(dialog).getByPlaceholderText('John Doe'), 'Priya Nair');
    await user.type(within(dialog).getByPlaceholderText('john@email.com'), 'priya@test.com');
    await user.type(dialog.querySelector('input[type="tel"]'), '9876543210');
    await user.clear(within(dialog).getByPlaceholderText('10'));
    await user.type(within(dialog).getByPlaceholderText('10'), '17.5');
    await user.click(within(dialog).getByRole('button', { name: 'Create & Send Invitation' }));

    await waitFor(() => expect(mockCreateSalesRep).toHaveBeenCalled());
    expect(mockCreateSalesRep.mock.calls[0][0]).toEqual({ name: 'Priya Nair', email: 'priya@test.com', phone: '+919876543210', commissionRate: 17.5 });
  });

  it('maps the backend online-reps array to row status', async () => {
    mockGetAllSalesReps.mockResolvedValue({
      status: 'success',
      data: [{ id: REP_ID, name: 'Priya Nair', email: 'priya@test.com', isActive: true }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });
    mockGetOnlineStatus.mockResolvedValue({ status: 'success', data: [{ id: REP_ID, name: 'Priya Nair' }] });

    render(<SalesRepManagement />);

    await waitFor(() => expect(screen.getByText('Priya Nair')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTitle('Online')).toBeInTheDocument());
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

  it('shows a sales rep as active after password change even when email is unverified', async () => {
    mockGetAllSalesReps.mockResolvedValue({
      status: 'success',
      data: [{ id: REP_ID, name: 'Priya Nair', email: 'priya@test.com', isActive: true, isEmailVerified: false, isTempPassword: false, mustChangePassword: false, lastLogin: '2026-12-03T10:00:00.000Z' }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });

    render(<SalesRepManagement />);

    expect(await screen.findByText('Priya Nair')).toBeInTheDocument();
    const row = screen.getByText('Priya Nair').closest('tr');
    expect(within(row).getByText('Active')).toBeInTheDocument();
    expect(within(row).queryByText('Pending Invite')).not.toBeInTheDocument();
    expect(within(row).queryByTitle('Resend Invitation Email')).not.toBeInTheDocument();
    expect(within(row).queryByText('Email Verification Pending')).not.toBeInTheDocument();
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
