import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { mockGetAllAdmins, mockDeleteUser, mockResetUserPassword, mockCreateAdmin, mockUpdateAdmin, mockUpdateAdminPermissions, mockUsePermission, mockToastError } = vi.hoisted(() => ({
  mockGetAllAdmins: vi.fn(),
  mockDeleteUser: vi.fn(),
  mockResetUserPassword: vi.fn(),
  mockCreateAdmin: vi.fn(),
  mockUpdateAdmin: vi.fn(),
  mockUpdateAdminPermissions: vi.fn(),
  mockUsePermission: vi.fn(),
  mockToastError: vi.fn(),
}));

vi.mock('../../../../../services/admin.service', () => ({
  default: {
    getAllAdmins: mockGetAllAdmins,
    createAdmin: mockCreateAdmin,
    deleteUser: mockDeleteUser,
    resetUserPassword: mockResetUserPassword,
    updateAdmin: mockUpdateAdmin,
    updateAdminPermissions: mockUpdateAdminPermissions,
    generateTemporaryPassword: () => 'Temp1234!@#$',
  },
}));

vi.mock('../../../../../contexts/PermissionContext', () => ({
  usePermission: mockUsePermission,
}));

vi.mock('@/lib/toast', () => ({
  default: { success: vi.fn(), error: mockToastError },
  Toaster: () => null,
}));

import AdminManagement from '../AdminManagement';

const ADMIN_ID = 'a0000000-0000-4000-8000-000000000001';

beforeEach(() => {
  mockUsePermission.mockReturnValue({ hasPermission: () => true, isSuperAdmin: true });
  mockGetAllAdmins.mockReset();
  mockDeleteUser.mockReset();
  mockResetUserPassword.mockReset();
  mockCreateAdmin.mockReset();
  mockUpdateAdmin.mockReset();
  mockUpdateAdminPermissions.mockReset();
  mockToastError.mockReset();
});

describe('AdminManagement', () => {
  it('filters admins by account status and clears the filter', async () => {
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [
          { id: ADMIN_ID, name: 'Active Admin', email: 'active@test.com', role: 'admin', isActive: true, isEmailVerified: true, permissions: [], canBeDeleted: true },
          { id: 'a0000000-0000-4000-8000-000000000004', name: 'Inactive Admin', email: 'inactive@test.com', role: 'admin', isActive: false, permissions: [], canBeDeleted: true },
          { id: 'a0000000-0000-4000-8000-000000000005', name: 'Super Admin User', email: 'super@test.com', role: 'superAdmin', isActive: true, isEmailVerified: true, permissions: [], canBeDeleted: true },
          { id: 'a0000000-0000-4000-8000-000000000006', name: 'Invited Admin', email: 'invited@test.com', role: 'admin', isActive: true, isEmailVerified: false, isTempPassword: true, permissions: [], canBeDeleted: true },
        ],
        pagination: { total: 2 },
      },
    });
    const user = userEvent.setup();
    render(<AdminManagement />);

    expect(await screen.findByText('Active Admin')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Account status'), 'inactive');

    expect(screen.getByText('Inactive Admin')).toBeInTheDocument();
    expect(screen.queryByText('Active Admin')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('Active Admin')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Role'), 'superAdmin');
    expect(screen.getByText('Super Admin User')).toBeInTheDocument();
    expect(screen.queryByText('Active Admin')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Role'), 'all');
    await user.selectOptions(screen.getByLabelText('Account status'), 'invited');
    expect(screen.getByText('Invited Admin')).toBeInTheDocument();
    expect(screen.queryByText('Active Admin')).not.toBeInTheDocument();
  });

  it('opens the Add Admin dialog at the wider size', async () => {
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: { users: [], pagination: { total: 0 } },
    });
    const user = userEvent.setup();
    render(<AdminManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Admin/ }));

    expect(await screen.findByRole('dialog', { name: 'Add New Admin' })).toHaveClass('sm:max-w-4xl');
  });

  it('shows a toast when required admin fields are missing', async () => {
    mockGetAllAdmins.mockResolvedValue({ status: 'success', data: { users: [], pagination: { total: 0 } } });
    const user = userEvent.setup();
    render(<AdminManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Admin/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Add New Admin' });
    await user.click(within(dialog).getByRole('button', { name: 'Create & Send Invitation' }));

    expect(mockToastError).toHaveBeenCalledWith('Please fill in all required fields');
  });

  it('creates an admin without sending a client-generated password', async () => {
    mockGetAllAdmins.mockResolvedValue({ status: 'success', data: { users: [], pagination: { total: 0 } } });
    mockCreateAdmin.mockResolvedValue({
      status: 'success',
      data: { user: { id: ADMIN_ID, name: 'New Admin', email: 'new.admin@test.com', isTempPassword: true, mustChangePassword: true }, invitationSent: true },
    });
    const user = userEvent.setup();
    render(<AdminManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Admin/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Add New Admin' });
    await user.type(within(dialog).getByPlaceholderText('e.g., John Doe'), 'New Admin');
    await user.type(within(dialog).getByPlaceholderText('john@company.com'), 'new.admin@test.com');
    await user.type(within(dialog).getByPlaceholderText('Enter phone number'), '4155552671');
    await user.click(within(dialog).getByRole('button', { name: 'Create & Send Invitation' }));

    await waitFor(() => expect(mockCreateAdmin).toHaveBeenCalled());
    expect(mockCreateAdmin.mock.calls[0][0]).not.toHaveProperty('password');
    expect(mockCreateAdmin.mock.calls[0][0]).toMatchObject({ name: 'New Admin', email: 'new.admin@test.com', role: 'admin' });
  });

  it('lays the Add Admin permissions out in two columns without a scroll box', async () => {
    mockGetAllAdmins.mockResolvedValue({ status: 'success', data: { users: [], pagination: { total: 0 } } });
    const user = userEvent.setup();
    render(<AdminManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Admin/ }));
    const list = await screen.findByTestId('add-admin-permissions');

    expect(list).toHaveClass('sm:grid-cols-2');
    expect(list).not.toHaveClass('max-h-48');
  });

  it('hides the Add Admin button from a regular admin', async () => {
    mockUsePermission.mockReturnValue({ hasPermission: () => true, isSuperAdmin: false });
    mockGetAllAdmins.mockResolvedValue({ status: 'success', data: { users: [], pagination: { total: 0 } } });
    render(<AdminManagement />);

    await screen.findByText('Admin Management');

    expect(screen.queryByRole('button', { name: /Add Admin/ })).not.toBeInTheDocument();
  });

  it('shows only View Details on an admin row for a regular admin', async () => {
    mockUsePermission.mockReturnValue({ hasPermission: () => true, isSuperAdmin: false });
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: 'b0000000-0000-4000-8000-000000000002', name: 'Other Admin', email: 'other@test.com', phone: '+14155552671', role: 'admin', isSuperAdmin: false, isActive: true, isEmailVerified: true, permissions: [] }],
        pagination: { total: 1 },
      },
    });
    render(<AdminManagement />);

    await screen.findByText('Other Admin');

    expect(screen.getByTitle('View Details')).toBeInTheDocument();
    expect(screen.queryByTitle('Edit Admin')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Delete Admin')).not.toBeInTheDocument();
  });

  it('lists all 16 permissions, including both settings permissions, for a super admin', async () => {
    mockUsePermission.mockReturnValue({ hasPermission: () => true, isSuperAdmin: true });
    mockGetAllAdmins.mockResolvedValue({ status: 'success', data: { users: [], pagination: { total: 0 } } });
    const user = userEvent.setup();
    render(<AdminManagement />);

    await user.click(await screen.findByRole('button', { name: /Add Admin/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Add New Admin' });

    expect(within(dialog).getAllByRole('checkbox')).toHaveLength(16);
    expect(within(dialog).getByRole('checkbox', { name: /^Manage Settings/ })).toBeInTheDocument();
  });

  it('opens the Edit Admin dialog at the wider size with a two-column permission list', async () => {
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: ADMIN_ID, name: 'Edit Me', email: 'edit@test.com', phone: '+14155552671', role: 'admin', isActive: true, isEmailVerified: true, permissions: [], canBeDeleted: true }],
        pagination: { total: 1 },
      },
    });
    const user = userEvent.setup();
    render(<AdminManagement />);

    expect(await screen.findByText('Edit Me')).toBeInTheDocument();
    await user.click(screen.getByTitle('Edit Admin'));

    expect(await screen.findByRole('dialog', { name: 'Edit Admin' })).toHaveClass('sm:max-w-4xl');
    expect(screen.getByTestId('edit-admin-permissions')).toHaveClass('sm:grid-cols-2');
  });

  it('renders admins from the real backend response shape (data.users, id not _id)', async () => {
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: ADMIN_ID, name: 'Alice Admin', email: 'alice@test.com', role: 'admin', isActive: true, permissions: [], canBeDeleted: true }],
        pagination: { total: 1 },
      },
    });

    render(<AdminManagement />);

    await waitFor(() => expect(screen.getByText('Alice Admin')).toBeInTheDocument());
  });

  it('shows an admin as active after password change even when email is unverified', async () => {
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: ADMIN_ID, name: 'Logged In Admin', email: 'logged.in@test.com', role: 'admin', isActive: true, isEmailVerified: false, isTempPassword: false, mustChangePassword: false, lastLogin: '2026-12-03T10:00:00.000Z', permissions: [], canBeDeleted: true }],
        pagination: { total: 1 },
      },
    });

    render(<AdminManagement />);

    expect(await screen.findByText('Logged In Admin')).toBeInTheDocument();
    const row = screen.getByText('Logged In Admin').closest('tr');
    expect(within(row).getAllByText('Active')).toHaveLength(2);
    expect(within(row).queryByText('Pending Invite')).not.toBeInTheDocument();
    expect(within(row).queryByText('Pending First Login')).not.toBeInTheDocument();
    expect(within(row).queryByText('Email Verification Pending')).not.toBeInTheDocument();
  });

  it('lets super admins use row actions on super-admin accounts', async () => {
    mockUsePermission.mockReturnValue({ hasPermission: () => true, isSuperAdmin: true });
    mockUpdateAdmin.mockResolvedValue({ status: 'success' });
    mockUpdateAdminPermissions.mockResolvedValue({ status: 'success' });
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: ADMIN_ID, name: 'Root Admin', email: 'root@test.com', phone: '+14155552671', role: 'superAdmin', isActive: true, isEmailVerified: true, permissions: [], canBeDeleted: false }],
        pagination: { total: 1 },
      },
    });

    const user = userEvent.setup();
    render(<AdminManagement />);

    expect(await screen.findByText('Root Admin')).toBeInTheDocument();
    expect(screen.getByTitle('Force Password Reset')).toBeInTheDocument();
    expect(screen.getByTitle('View Details')).toBeInTheDocument();
    expect(screen.getByTitle('Delete Admin')).toBeEnabled();
    expect(screen.queryByText('Protected Account')).not.toBeInTheDocument();

    await user.click(screen.getByTitle('View Details'));
    expect(await screen.findByText('All Permissions (Super Admin)')).toBeInTheDocument();
  });

  it('hides the Edit button on a super-admin row', async () => {
    mockUsePermission.mockReturnValue({ hasPermission: () => true, isSuperAdmin: true });
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: ADMIN_ID, name: 'Root Admin', email: 'root@test.com', phone: '+14155552671', role: 'superAdmin', isActive: true, isEmailVerified: true, permissions: [], canBeDeleted: false }],
        pagination: { total: 1 },
      },
    });

    render(<AdminManagement />);

    expect(await screen.findByText('Root Admin')).toBeInTheDocument();
    expect(screen.queryByTitle('Edit Admin')).not.toBeInTheDocument();
  });

  it('shows all 16 permissions for a super admin whose account saves only 9', async () => {
    const nine = ['manage_users', 'manage_sales_reps', 'manage_vendors', 'manage_admins', 'view_reports', 'manage_billing', 'view_billing', 'manage_leads', 'manage_packages'];
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: ADMIN_ID, name: 'Root Admin', email: 'root@test.com', phone: '+14155552671', role: 'superAdmin', isSuperAdmin: true, isActive: true, isEmailVerified: true, permissions: nine, canBeDeleted: false }],
        pagination: { total: 1 },
      },
    });

    render(<AdminManagement />);

    expect(await screen.findByText('All 16 permissions')).toBeInTheDocument();
    expect(screen.queryByText('9 permissions')).not.toBeInTheDocument();
  });

  it('shows the saved permission count for a regular admin', async () => {
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: ADMIN_ID, name: 'Plain Admin', email: 'plain@test.com', phone: '+14155552671', role: 'admin', isActive: true, isEmailVerified: true, permissions: ['manage_leads', 'view_billing'], canBeDeleted: true }],
        pagination: { total: 1 },
      },
    });

    render(<AdminManagement />);

    expect(await screen.findByText('2 permissions')).toBeInTheDocument();
  });

  it('disables Delete only on the signed-in user\'s own row', async () => {
    localStorage.setItem('user', JSON.stringify({ id: ADMIN_ID, role: 'superAdmin', isSuperAdmin: true }));
    mockUsePermission.mockReturnValue({ hasPermission: () => true, isSuperAdmin: true });
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [
          { id: ADMIN_ID, name: 'Me Root', email: 'me@test.com', phone: '+14155552671', role: 'superAdmin', isActive: true, isEmailVerified: true, permissions: [], canBeDeleted: false },
          { id: 'a0000000-0000-4000-8000-000000000002', name: 'Other Root', email: 'other@test.com', phone: '+14155552672', role: 'superAdmin', isActive: true, isEmailVerified: true, permissions: [], canBeDeleted: false },
        ],
        pagination: { total: 2 },
      },
    });

    try {
      render(<AdminManagement />);

      expect(await screen.findByText('Other Root')).toBeInTheDocument();
      expect(screen.getByTitle('You cannot delete your own account')).toBeDisabled();
      expect(screen.getByTitle('Delete Admin')).toBeEnabled();
    } finally {
      localStorage.removeItem('user');
    }
  });

  it('keeps the Edit button on a regular admin row', async () => {
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: ADMIN_ID, name: 'Plain Admin', email: 'plain@test.com', phone: '+14155552671', role: 'admin', isActive: true, isEmailVerified: true, permissions: [], canBeDeleted: true }],
        pagination: { total: 1 },
      },
    });

    render(<AdminManagement />);

    expect(await screen.findByText('Plain Admin')).toBeInTheDocument();
    expect(screen.getByTitle('Edit Admin')).toBeInTheDocument();
  });

  it('saves the View Billing permission when selected', async () => {
    mockUpdateAdmin.mockResolvedValue({ status: 'success' });
    mockUpdateAdminPermissions.mockResolvedValue({ status: 'success' });
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: ADMIN_ID, name: 'Billing Admin', email: 'billing@test.com', phone: '+14155552671', role: 'admin', isActive: true, isEmailVerified: true, permissions: [], canBeDeleted: true }],
        pagination: { total: 1 },
      },
    });

    const user = userEvent.setup();
    render(<AdminManagement />);

    expect(await screen.findByText('Billing Admin')).toBeInTheDocument();
    await user.click(screen.getByTitle('Edit Admin'));
    const dialog = await screen.findByRole('dialog', { name: 'Edit Admin' });
    await user.click(within(dialog).getByRole('checkbox', { name: /View Billing/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Update Admin' }));

    await waitFor(() => expect(mockUpdateAdminPermissions).toHaveBeenCalledWith(
      ADMIN_ID,
      expect.arrayContaining(['view_billing']),
    ));
  });

  it('sends the real Postgres id (not undefined) when deleting an admin (regression)', async () => {
    mockGetAllAdmins.mockResolvedValue({
      status: 'success',
      data: {
        users: [{ id: ADMIN_ID, name: 'Alice Admin', email: 'alice@test.com', role: 'admin', isActive: true, permissions: [], canBeDeleted: true }],
        pagination: { total: 1 },
      },
    });
    mockDeleteUser.mockResolvedValue({ status: 'success' });

    const user = userEvent.setup();
    render(<AdminManagement />);

    await waitFor(() => expect(screen.getByText('Alice Admin')).toBeInTheDocument());

    await user.click(screen.getByTitle('Delete Admin'));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Admin' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mockDeleteUser).toHaveBeenCalledWith(ADMIN_ID));
    expect(mockDeleteUser).not.toHaveBeenCalledWith(undefined);
  });
});
