import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { mockGetAllVendors, mockDeleteVendor, mockCreateVendor, mockToastError } = vi.hoisted(() => ({
  mockGetAllVendors: vi.fn(),
  mockDeleteVendor: vi.fn(),
  mockCreateVendor: vi.fn(),
  mockToastError: vi.fn(),
}));

vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), error: mockToastError } }));

vi.mock('../../../../../services/vendor.service', () => ({
  default: {
    getAllVendors: mockGetAllVendors,
    deleteVendor: mockDeleteVendor,
    resetVendorPassword: vi.fn(),
    updateVendor: vi.fn(),
    createVendor: mockCreateVendor,
    getVendorStats: vi.fn().mockResolvedValue({ status: 'success', data: {} }),
    validateVendorData: () => ({ isValid: true, errors: {} }),
    cleanVendorData: (d) => d,
    getServiceTypeLabel: (t) => t,
    getStatusLabel: (s) => s,
    formatDate: () => '—',
  },
}));

import VendorManagement from '../VendorManagement';

const VENDOR_ID = 'a0000000-0000-4000-8000-000000000003';

beforeEach(() => {
  mockGetAllVendors.mockReset();
  mockDeleteVendor.mockReset();
  mockCreateVendor.mockReset();
  mockToastError.mockReset();
});

describe('VendorManagement', () => {
  it('opens the Add Vendor dialog at the wider size', async () => {
    mockGetAllVendors.mockResolvedValue({
      status: 'success',
      data: [],
      pagination: { total: 0, page: 1, limit: 10, pages: 1 },
    });
    const user = userEvent.setup();
    render(<VendorManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Vendor/ }));

    expect(await screen.findByRole('dialog', { name: 'Add New Vendor' })).toHaveClass('sm:max-w-4xl');
  });

  it('shows a toast when the vendor phone number is missing', async () => {
    mockGetAllVendors.mockResolvedValue({ status: 'success', data: [], pagination: { total: 0, page: 1, limit: 10, pages: 1 } });
    const user = userEvent.setup();
    render(<VendorManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Vendor/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Add New Vendor' });
    await user.click(within(dialog).getByRole('button', { name: 'Create Vendor' }));

    expect(mockToastError).toHaveBeenCalledWith('Please provide a valid phone number for US');
  });

  it('creates a vendor without sending phone-picker metadata to the API', async () => {
    mockGetAllVendors.mockImplementation(() => Promise.resolve(
      mockCreateVendor.mock.calls.length
        ? { status: 'success', data: [{ id: VENDOR_ID, name: 'Sunrise Hotels', email: 'sunrise@test.com', businessName: 'Sunrise Hotels', isActive: true }], pagination: { total: 1, page: 1, limit: 10, pages: 1 } }
        : { status: 'success', data: [], pagination: { total: 0, page: 1, limit: 10, pages: 1 } }
    ));
    mockCreateVendor.mockResolvedValue({ status: 'success', data: { vendor: { id: VENDOR_ID }, invitationSent: true } });
    const user = userEvent.setup();
    render(<VendorManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Vendor/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Add New Vendor' });
    mockGetAllVendors.mockClear();
    fireEvent.change(within(dialog).getByPlaceholderText('Contact Person Name'), { target: { value: 'Sunrise Hotels' } });
    fireEvent.change(within(dialog).getByPlaceholderText('contact@vendor.com'), { target: { value: 'sunrise@test.com' } });
    fireEvent.change(dialog.querySelector('input[type="tel"]'), { target: { value: '4155552671' } });
    fireEvent.change(within(dialog).getByPlaceholderText('Business/Company Name'), { target: { value: 'Sunrise Hotels' } });
    await user.selectOptions(dialog.querySelector('select'), 'hotel');
    fireEvent.change(within(dialog).getByPlaceholderText('Business Reg. Number'), { target: { value: 'REG-123' } });
    fireEvent.change(within(dialog).getByPlaceholderText('Tax ID'), { target: { value: 'TAX-123' } });
    await user.click(within(dialog).getByRole('button', { name: 'Create Vendor' }));

    await waitFor(() => expect(mockCreateVendor).toHaveBeenCalled());
    const payload = mockCreateVendor.mock.calls[0][0];
    expect(payload).not.toHaveProperty('phoneCountry');
    expect(payload.contactPerson).not.toHaveProperty('phoneCountry');
    expect(payload).toMatchObject({ name: 'Sunrise Hotels', email: 'sunrise@test.com', serviceType: 'hotel' });
    expect(await screen.findByText('sunrise@test.com')).toBeInTheDocument();
    expect(mockGetAllVendors).toHaveBeenCalledWith(expect.objectContaining({ page: 1, limit: 10 }));
  });

  it('shows the shared tab loading state while the vendor request is pending', () => {
    mockGetAllVendors.mockReturnValue(new Promise(() => {}));

    render(<VendorManagement />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading vendors...');
  });

  it('renders vendors from the real backend response (id, not _id)', async () => {
    mockGetAllVendors.mockResolvedValue({
      status: 'success',
      data: [{ id: VENDOR_ID, name: 'Ahmed Hassan', email: 'ahmed@test.com', isActive: true, vendorProfile: { businessName: 'Sunrise Hotels', serviceType: 'hotel', vendorStatus: 'verified' } }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });

    render(<VendorManagement />);

    await waitFor(() => expect(screen.getByText('Sunrise Hotels')).toBeInTheDocument());
    const row = screen.getByText('Sunrise Hotels').closest('tr');
    expect(within(row).getByText('Hotel')).toBeInTheDocument();
  });

  it('shows a vendor as active after password change even when email is unverified', async () => {
    mockGetAllVendors.mockResolvedValue({
      status: 'success',
      data: [{ id: VENDOR_ID, name: 'Ahmed Hassan', email: 'ahmed@test.com', businessName: 'Sunrise Hotels', isActive: true, isEmailVerified: false, isTempPassword: false, mustChangePassword: false, lastLogin: '2026-12-03T10:00:00.000Z' }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });

    render(<VendorManagement />);

    expect(await screen.findByText('Sunrise Hotels')).toBeInTheDocument();
    const row = screen.getByText('Sunrise Hotels').closest('tr');
    expect(within(row).getByText('Active')).toBeInTheDocument();
    expect(within(row).queryByText('Pending First Login')).not.toBeInTheDocument();
    expect(within(row).queryByTitle('Resend Invitation Email')).not.toBeInTheDocument();
    expect(within(row).queryByText('Email Verification Pending')).not.toBeInTheDocument();
  });

  it('uses the API total for pagination and loads the requested page', async () => {
    const vendors = Array.from({ length: 10 }, (_, index) => ({
      id: `vendor-${index}`,
      name: `Vendor ${index}`,
      email: `vendor${index}@test.com`,
      businessName: `Business ${index}`,
      isActive: true,
    }));
    mockGetAllVendors.mockImplementation((params) => Promise.resolve({
      status: 'success',
      data: vendors,
      pagination: { total: 25, page: params.page, limit: 10, pages: 3 },
    }));
    const user = userEvent.setup();
    render(<VendorManagement />);

    await screen.findByText('Business 0');
    expect(screen.getByText(/Showing/)).toHaveTextContent('Showing 1 to 10 of 25 items');
    await user.click(screen.getByRole('button', { name: '2' }));

    await waitFor(() => expect(mockGetAllVendors).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, limit: 10 })));
  });

  it('debounces search and keeps the table visible while results load', async () => {
    mockGetAllVendors.mockResolvedValue({
      status: 'success',
      data: [{ id: VENDOR_ID, name: 'Sunrise', email: 'sunrise@test.com', businessName: 'Sunrise Hotels', isActive: true }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });
    const user = userEvent.setup();
    render(<VendorManagement />);

    await screen.findByText('Sunrise Hotels');
    mockGetAllVendors.mockClear();
    mockGetAllVendors.mockReturnValue(new Promise(() => {}));
    await user.type(screen.getByPlaceholderText('Search vendors by name or email...'), 'sunrise');

    await waitFor(() => expect(mockGetAllVendors).toHaveBeenCalledTimes(1));
    expect(mockGetAllVendors).toHaveBeenCalledWith(expect.objectContaining({ search: 'sunrise', page: 1 }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Sunrise Hotels')).toBeInTheDocument();
  });

  it('sends the real id (via the _id-or-id fallback) when deleting a vendor (regression)', async () => {
    mockGetAllVendors.mockResolvedValueOnce({
      status: 'success',
      data: [{ id: VENDOR_ID, name: 'Ahmed Hassan', email: 'ahmed@test.com', businessName: 'Sunrise Hotels', isActive: true, vendorStatus: 'verified' }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    }).mockResolvedValue({ status: 'success', data: [], pagination: { total: 0, page: 1, limit: 10, pages: 1 } });
    mockDeleteVendor.mockResolvedValue({ status: 'success' });

    const user = userEvent.setup();
    render(<VendorManagement />);

    await waitFor(() => expect(screen.getByText('Sunrise Hotels')).toBeInTheDocument());

    await user.click(screen.getByTitle('Delete Vendor'));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Vendor' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mockDeleteVendor).toHaveBeenCalledWith(VENDOR_ID));
    expect(mockDeleteVendor).not.toHaveBeenCalledWith(undefined);
    await waitFor(() => expect(screen.queryByText('Sunrise Hotels')).not.toBeInTheDocument());
  });

  it('sends isActive (not vendorStatus) for the "Active Status" filter (regression: this used to mis-send vendorStatus=active, which the now-strict backend validator would 400 on)', async () => {
    mockGetAllVendors.mockResolvedValue({ status: 'success', data: [], pagination: { total: 0, page: 1, limit: 10, pages: 1 } });

    const user = userEvent.setup();
    render(<VendorManagement />);

    await waitFor(() => expect(mockGetAllVendors).toHaveBeenCalled());
    mockGetAllVendors.mockClear();

    const statusSelect = screen.getByDisplayValue('All vendors');
    await user.selectOptions(statusSelect, 'active');

    await waitFor(() => expect(mockGetAllVendors).toHaveBeenCalled());
    const callParams = mockGetAllVendors.mock.calls[0][0];
    expect(callParams.isActive).toBe(true);
    expect(callParams).not.toHaveProperty('vendorStatus');
  });
});
