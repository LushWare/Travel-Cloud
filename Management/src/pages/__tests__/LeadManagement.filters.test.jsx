import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const {
  mockGetAllLeads, mockGetLeadStats, mockGetSalesReps, mockGetAssignmentSettings, mockGetStoredUser,
  router,
} = vi.hoisted(() => ({
  mockGetAllLeads: vi.fn(),
  mockGetLeadStats: vi.fn(),
  mockGetSalesReps: vi.fn(),
  mockGetAssignmentSettings: vi.fn(),
  mockGetStoredUser: vi.fn(),
  router: { params: new URLSearchParams(), setParams: vi.fn() },
}));

vi.mock('../../services/api', () => ({
  leadAPI: { getAllLeads: mockGetAllLeads, getLeadStats: mockGetLeadStats, getAssignmentSettings: mockGetAssignmentSettings },
  adminAPI: { getSalesReps: mockGetSalesReps },
  authAPI: { getStoredUser: mockGetStoredUser },
}));

vi.mock('react-router-dom', () => ({
  useSearchParams: () => [router.params, router.setParams],
  useNavigate: () => vi.fn(),
}));

vi.mock('@/lib/toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

// Keep LeadFilters real so we can drive its status tabs; stub the rest so this
// suite only guards the filter -> fetch wiring.
vi.mock('../../features/lead-management/components/LeadStats', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/LeadTable', () => ({
  default: ({ salesReps = [] }) => <div data-testid="lead-table-reps">{salesReps.map((rep) => rep.name).join(', ')}</div>,
}));
vi.mock('../../features/lead-management/components/NewLeadDialog', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/EditLeadDialog', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/RemarksDialog', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/WhatsAppHistoryDialog', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/FilterDialog', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/SettingsDialog', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/StatusChangeDialog', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/ActiveSalesRepsDialog', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/LeadDetailsDialog', () => ({
  default: ({ lead }) => (lead ? <div data-testid="lead-detail">{lead.id || lead._id}</div> : null),
}));
vi.mock('../../features/lead-management/components/LeadSectionView', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/quotation/QuotationModal', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/InvoiceDialog', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/ReceiptDialog', () => ({ default: () => null }));
vi.mock('../../features/lead-management/components/VoucherDialog', () => ({ default: () => null }));

import LeadManagement from '../LeadManagement';

beforeEach(() => {
  vi.clearAllMocks();
  router.params = new URLSearchParams();
  router.setParams.mockReset();
  mockGetAllLeads.mockResolvedValue({ success: true, data: [], pagination: { pages: 1, total: 0 } });
  mockGetLeadStats.mockResolvedValue({ success: true, summary: { total: 0 }, data: [] });
  mockGetSalesReps.mockResolvedValue({ success: true, data: [] });
  mockGetAssignmentSettings.mockResolvedValue({ success: true, data: {} });
  mockGetStoredUser.mockReturnValue(null);
});

function lastParams() {
  const calls = mockGetAllLeads.mock.calls;
  return calls[calls.length - 1][0];
}

describe('LeadManagement status filter wiring', () => {
  it('filters leads by the selected Sales Rep for admins', async () => {
    const user = userEvent.setup();
    const repId = 'a0000000-0000-4000-8000-000000000010';
    mockGetStoredUser.mockReturnValue({ role: 'admin' });
    mockGetSalesReps.mockResolvedValue({
      success: true,
      data: [{ id: repId, name: 'Sana Perera', isActive: true }],
    });
    render(<LeadManagement />);

    await user.click(await screen.findByRole('combobox', { name: 'Filter by sales representative' }));
    await user.click(await screen.findByRole('option', { name: 'Sana Perera' }));

    await waitFor(() => expect(lastParams()).toMatchObject({ assignedToId: repId }));
    expect(screen.getByRole('combobox', { name: 'Filter by sales representative' })).toHaveTextContent('Sana Perera');
  });

  it('does not show the all-reps filter to a Sales Rep', async () => {
    mockGetStoredUser.mockReturnValue({ role: 'salesRep' });
    render(<LeadManagement />);

    await waitFor(() => expect(mockGetAllLeads).toHaveBeenCalled());
    expect(screen.queryByRole('combobox', { name: 'Filter by sales representative' })).not.toBeInTheDocument();
  });

  it('keeps the signed-in Sales Rep name available for lead assignee labels when rep lookup fails', async () => {
    mockGetStoredUser.mockReturnValue({ role: 'salesRep', id: 'rep-current', name: 'Current Rep' });
    mockGetSalesReps.mockRejectedValue(new Error('Rep directory unavailable'));
    mockGetAllLeads.mockResolvedValue({
      success: true,
      data: [{ id: 'lead-current', assignedToId: 'rep-current' }],
      pagination: { pages: 1, total: 1 },
    });

    render(<LeadManagement />);

    expect(await screen.findByTestId('lead-table-reps')).toHaveTextContent('Current Rep');
  });

  it('shows the combined rep-attention count from lead stats', async () => {
    mockGetLeadStats.mockResolvedValue({
      success: true,
      summary: { total: 8, needsRepAttention: 3 },
      data: [{ _id: 'REVISION', count: 2 }],
    });
    render(<LeadManagement />);

    const tab = await screen.findByRole('tab', { name: /needs rep attention/i });
    expect(within(tab).getByText('3')).toBeInTheDocument();
    expect(within(await screen.findByRole('tab', { name: /revision/i })).getByText('2')).toBeInTheDocument();
  });

  it('filters rep attention without treating it as a lifecycle status', async () => {
    const user = userEvent.setup();
    render(<LeadManagement />);
    await waitFor(() => expect(mockGetAllLeads).toHaveBeenCalled());

    await user.click(await screen.findByRole('tab', { name: /needs rep attention/i }));

    await waitFor(() => {
      expect(lastParams()).toMatchObject({ needsRepAttention: 'true' });
      expect(lastParams()).not.toHaveProperty('status');
      expect(lastParams()).not.toHaveProperty('lifecycleStatus');
    });
  });

  it('keeps using the status param for normal lifecycle tabs', async () => {
    const user = userEvent.setup();
    render(<LeadManagement />);
    await waitFor(() => expect(mockGetAllLeads).toHaveBeenCalled());

    await user.click(await screen.findByRole('tab', { name: /drafting/i }));

    await waitFor(() => {
      const params = lastParams();
      expect(params).toMatchObject({ status: 'DRAFTING' });
      expect(params).not.toHaveProperty('lifecycleStatus');
    });
  });

  it('filters Revision using the lifecycle status parameter', async () => {
    const user = userEvent.setup();
    render(<LeadManagement />);
    await waitFor(() => expect(mockGetAllLeads).toHaveBeenCalled());

    await user.click(await screen.findByRole('tab', { name: /revision/i }));

    await waitFor(() => {
      expect(lastParams()).toMatchObject({ status: 'REVISION' });
      expect(lastParams()).not.toHaveProperty('lifecycleStatus');
    });
  });
});

describe('LeadManagement — notification deep links', () => {
  it('requests and labels only the lead ids named by the URL', async () => {
    router.params = new URLSearchParams('ids=lead-1%2Clead-2');
    mockGetAllLeads.mockResolvedValue({
      success: true,
      data: [{ id: 'lead-1' }, { id: 'lead-2' }],
      pagination: { pages: 1, total: 2 },
    });

    render(<LeadManagement />);

    await waitFor(() => expect(lastParams()).toMatchObject({
      ids: 'lead-1,lead-2',
      limit: 200,
      page: 1,
    }));
    expect(await screen.findByText(/Active filter: linked leads/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear filter' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^All/ })).not.toBeInTheDocument();
  });

  it('opens the requested lead detail when open=1 accompanies leadId', async () => {
    router.params = new URLSearchParams('leadId=lead-1&open=1');
    mockGetAllLeads.mockResolvedValue({
      success: true,
      data: [{ id: 'lead-1', name: 'Alice' }],
      pagination: { pages: 1, total: 1 },
    });

    render(<LeadManagement />);

    await waitFor(() => expect(screen.getByTestId('lead-detail')).toHaveTextContent('lead-1'));
  });
});
