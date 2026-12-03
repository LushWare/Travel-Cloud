import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockFindUnique, mockFindMany, mockCount, mockCreate, mockUpdate, mockDelete, mockGroupBy, mockSendInvitation } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockFindMany: vi.fn(),
  mockCount: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockGroupBy: vi.fn(),
  mockSendInvitation: vi.fn(),
}));

vi.mock('../../utils/staffInvitationEmail.js', () => ({ sendStaffInvitationSafely: mockSendInvitation }));

vi.mock('../../db/client.js', () => ({
  default: {
    user: {
      findUnique: mockFindUnique,
      findMany: mockFindMany,
      count: mockCount,
      create: mockCreate,
      update: mockUpdate,
      delete: mockDelete,
      groupBy: mockGroupBy,
    },
  },
}));

import {
  getDashboardStats, getAllUsers, getUserById, createStaff, updateUser, deleteUser,
  updateUserStatus, resetUserPassword, getAdminPermissions, updateAdminPermissions,
  getAvailablePermissions, getSuperAdminInfo, listSuperAdmins, promoteSuperAdmin, demoteSuperAdmin,
} from '../admin.controller.js';

const ID = '11111111-1111-4111-8111-111111111111';
const STAFF_PERMISSIONS = ['manage_users', 'manage_sales_reps', 'manage_vendors', 'manage_admins'];
const ACTOR = { id: '22222222-2222-4222-8222-222222222222', role: 'admin', permissions: STAFF_PERMISSIONS };
const ROOT = { id: 'root-1', role: 'superAdmin', isSuperAdmin: true, permissions: [] };

function buildReqRes({ body = {}, params = {}, query = {}, user = ACTOR } = {}) {
  const req = { body, params, query, user };
  const res = { json: vi.fn(), status: vi.fn().mockReturnThis() };
  const next = vi.fn();
  return { req, res, next };
}

beforeEach(() => {
  mockFindUnique.mockReset();
  mockFindMany.mockReset();
  mockCount.mockReset();
  mockCreate.mockReset();
  mockUpdate.mockReset();
  mockDelete.mockReset();
  mockGroupBy.mockReset();
  mockSendInvitation.mockReset().mockResolvedValue(true);
});

describe('getDashboardStats', () => {
  it('aggregates total/active/inactive/byRole/recentUsers', async () => {
    mockCount.mockResolvedValueOnce(5).mockResolvedValueOnce(4);
    mockGroupBy.mockResolvedValue([{ role: 'customer', _count: 5 }]);
    mockFindMany.mockResolvedValue([{ id: ID, name: 'Recent' }]);
    const { req, res, next } = buildReqRes();

    await getDashboardStats(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: { total: 5, active: 4, inactive: 1, byRole: [{ role: 'customer', _count: 5 }], recentUsers: [{ id: ID, name: 'Recent' }] },
    });
  });
});

describe('getAllUsers', () => {
  it('returns a flat array with top-level pagination', async () => {
    mockFindMany.mockResolvedValue([{ id: ID, password: 'hash' }]);
    mockCount.mockResolvedValue(1);
    const { req, res, next } = buildReqRes();

    await getAllUsers(req, res, next);

    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: [{ id: ID }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });
  });
});

describe('getUserById', () => {
  it('returns 404 when not found', async () => {
    mockFindUnique.mockResolvedValue(null);
    const { req, res, next } = buildReqRes({ params: { id: ID } });

    await getUserById(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
  });
});

describe('createStaff', () => {
  const valid = { name: 'New Admin', email: 'newadmin@test.com', role: 'admin' };

  it('creates staff with a temp password and filters unknown permissions', async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockResolvedValue({ id: ID, name: 'New Admin', password: 'hashed' });
    const { req, res, next } = buildReqRes({ user: ROOT, body: { ...valid, permissions: ['manage_leads'] } });

    await createStaff(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ permissions: ['manage_leads'], isTempPassword: true, mustChangePassword: true }),
    }));
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json.mock.calls[0][0].data.tempPassword).toBeTruthy();
    expect(mockSendInvitation).toHaveBeenCalledWith(expect.objectContaining({ email: 'newadmin@test.com', role: 'admin' }));
    expect(res.json.mock.calls[0][0].data.invitationSent).toBe(true);
  });

  it('does not let a regular admin grant AI settings access while creating an admin', async () => {
    const { req, res, next } = buildReqRes({
      body: { ...valid, permissions: ['manage_ai_settings'] },
    });

    await createStaff(req, res, next);

    expect(mockCreate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it('rejects a permissions entry that is not on the allowed list at the validation layer', async () => {
    const { req, res, next } = buildReqRes({ body: { ...valid, permissions: ['not_a_real_permission'] } });

    await createStaff(req, res, next);

    expect(mockCreate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('rejects a duplicate email', async () => {
    mockFindUnique.mockResolvedValue({ id: 'existing' });
    const { req, res, next } = buildReqRes({ user: ROOT, body: valid });

    await createStaff(req, res, next);

    expect(mockCreate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });
});

describe('updateUser', () => {
  it('updates the email when it is not already assigned to another user', async () => {
    mockFindUnique
      .mockResolvedValueOnce({ id: ID, role: 'admin', permissions: [] })
      .mockResolvedValueOnce(null);
    mockUpdate.mockResolvedValue({ id: ID, email: 'newadmin@test.com' });
    const { req, res, next } = buildReqRes({ user: ROOT,
      params: { id: ID },
      body: { email: 'NEWADMIN@TEST.COM' },
    });

    await updateUser(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: ID },
      data: { email: 'newadmin@test.com' },
    });
  });

  it('rejects an email already assigned to another user', async () => {
    mockFindUnique
      .mockResolvedValueOnce({ id: ID, role: 'admin', permissions: [] })
      .mockResolvedValueOnce({ id: 'another-user' });
    const { req, res, next } = buildReqRes({ user: ROOT,
      params: { id: ID },
      body: { email: 'taken@test.com' },
    });

    await updateUser(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('filters the permissions array through the allowed list on update', async () => {
    mockFindUnique.mockResolvedValue({ role: 'admin', permissions: [] });
    mockUpdate.mockResolvedValue({ id: ID, permissions: ['manage_vendors'] });
    const { req, res, next } = buildReqRes({ user: ROOT, params: { id: ID }, body: { permissions: ['manage_vendors'] } });

    await updateUser(req, res, next);

    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: ID },
      data: { permissions: ['manage_vendors'] },
    });
  });

  it('does not let a regular admin grant AI settings access through user updates', async () => {
    mockFindUnique.mockResolvedValue({ role: 'admin', permissions: [] });
    const { req, res, next } = buildReqRes({
      params: { id: ID },
      body: { permissions: ['manage_ai_settings'] },
    });

    await updateUser(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });
});

describe('deleteUser', () => {
  it('deletes an admin account marked canBeDeleted false', async () => {
    mockFindUnique.mockResolvedValue({ id: ID, role: 'admin', canBeDeleted: false });
    const { req, res, next } = buildReqRes({ user: ROOT, params: { id: ID } });

    await deleteUser(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalledWith({ where: { id: ID } });
  });

  it('refuses to let a regular admin delete a super admin', async () => {
    mockFindUnique.mockResolvedValue({ id: ID, role: 'superAdmin', isSuperAdmin: true });
    mockCount.mockResolvedValue(3);
    const { req, res, next } = buildReqRes({ params: { id: ID } });

    await deleteUser(req, res, next);

    expect(mockDelete).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });
});

describe('updateUserStatus', () => {
  it('sets isActive explicitly', async () => {
    mockFindUnique.mockResolvedValue({ id: ID, role: 'admin' });
    mockUpdate.mockResolvedValue({ id: ID, isActive: false });
    const { req, res, next } = buildReqRes({ user: ROOT, params: { id: ID }, body: { isActive: false } });

    await updateUserStatus(req, res, next);

    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: ID }, data: { isActive: false } });
  });

  it('rejects a missing isActive with 400', async () => {
    const { req, res, next } = buildReqRes({ params: { id: ID }, body: {} });

    await updateUserStatus(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });
});

describe('resetUserPassword', () => {
  it('returns a fresh temp password and flags the account for a forced change', async () => {
    mockFindUnique.mockResolvedValue({ id: ID, role: 'admin' });
    mockUpdate.mockResolvedValue({ id: ID });
    const { req, res, next } = buildReqRes({ user: ROOT, params: { id: ID } });

    await resetUserPassword(req, res, next);

    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: ID },
      data: expect.objectContaining({ isTempPassword: true, mustChangePassword: true }),
    });
    expect(res.json.mock.calls[0][0].data.tempPassword).toBeTruthy();
  });
});

describe('getAdminPermissions', () => {
  it('returns permissions and role', async () => {
    mockFindUnique.mockResolvedValue({ permissions: ['manage_leads'], role: 'admin' });
    const { req, res, next } = buildReqRes({ params: { id: ID } });

    await getAdminPermissions(req, res, next);

    expect(res.json).toHaveBeenCalledWith({ status: 'success', data: { permissions: ['manage_leads'], role: 'admin' } });
  });

  it('returns 404 when the user does not exist', async () => {
    mockFindUnique.mockResolvedValue(null);
    const { req, res, next } = buildReqRes({ params: { id: ID } });

    await getAdminPermissions(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
  });
});

describe('updateAdminPermissions', () => {
  it('clears permissions to an empty array when the body omits the field', async () => {
    mockFindUnique.mockResolvedValue({ role: 'admin', permissions: [] });
    mockUpdate.mockResolvedValue({ id: ID, permissions: [] });
    const { req, res, next } = buildReqRes({ user: ROOT, params: { id: ID }, body: {} });

    await updateAdminPermissions(req, res, next);

    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: ID }, data: { permissions: [] } });
  });

  it('rejects an unknown permission string', async () => {
    const { req, res, next } = buildReqRes({ params: { id: ID }, body: { permissions: ['hack_the_mainframe'] } });

    await updateAdminPermissions(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('does not let a regular admin grant AI settings access', async () => {
    mockFindUnique.mockResolvedValue({ role: 'admin', permissions: [] });
    const { req, res, next } = buildReqRes({
      params: { id: ID },
      body: { permissions: ['manage_ai_settings'] },
    });

    await updateAdminPermissions(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it('allows a Super Admin to grant AI settings access to an admin', async () => {
    mockFindUnique.mockResolvedValue({ role: 'admin', permissions: [] });
    mockUpdate.mockResolvedValue({ id: ID, role: 'admin', permissions: ['manage_ai_settings'] });
    const { req, res, next } = buildReqRes({
      params: { id: ID },
      body: { permissions: ['manage_ai_settings'] },
      user: { id: 'root-1', role: 'superAdmin', isSuperAdmin: true },
    });

    await updateAdminPermissions(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: ID }, data: { permissions: ['manage_ai_settings'] } });
  });

  it('does not let a regular admin grant Settings access', async () => {
    mockFindUnique.mockResolvedValue({ role: 'admin', permissions: [] });
    const { req, res, next } = buildReqRes({
      params: { id: ID },
      body: { permissions: ['manage_settings'] },
    });

    await updateAdminPermissions(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it('does not let a regular admin revoke Settings access', async () => {
    mockFindUnique.mockResolvedValue({ role: 'admin', permissions: ['manage_settings'] });
    const { req, res, next } = buildReqRes({ params: { id: ID }, body: { permissions: [] } });

    await updateAdminPermissions(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it('rejects Settings access for a sales rep even from a Super Admin', async () => {
    mockFindUnique.mockResolvedValue({ role: 'salesRep', permissions: [] });
    const { req, res, next } = buildReqRes({
      params: { id: ID },
      body: { permissions: ['manage_settings'] },
      user: { id: 'root-1', role: 'superAdmin', isSuperAdmin: true },
    });

    await updateAdminPermissions(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('lets a super admin grant the new page permissions', async () => {
    const pages = ['view_dashboard', 'manage_flights', 'manage_hotels', 'view_ai_insights', 'manage_careers'];
    mockFindUnique.mockResolvedValue({ role: 'admin', permissions: [] });
    mockUpdate.mockResolvedValue({ id: ID, role: 'admin', permissions: pages });
    const { req, res, next } = buildReqRes({ user: ROOT, params: { id: ID }, body: { permissions: pages } });

    await updateAdminPermissions(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: ID }, data: { permissions: pages } });
  });
});

describe('getAvailablePermissions', () => {
  it('returns the canonical permission list', async () => {
    const { req, res, next } = buildReqRes();

    await getAvailablePermissions(req, res, next);

    const permissions = res.json.mock.calls[0][0].data.permissions;
    expect(permissions).toContain('manage_users');
    expect(permissions).toContain('manage_admins');
    expect(permissions).not.toContain('manage_ai_settings');
  });

  it('hides Settings access from a regular admin', async () => {
    const { req, res, next } = buildReqRes();

    await getAvailablePermissions(req, res, next);

    expect(res.json.mock.calls[0][0].data.permissions).not.toContain('manage_settings');
  });

  it('includes the page permissions for a regular admin', async () => {
    const { req, res, next } = buildReqRes();

    await getAvailablePermissions(req, res, next);

    expect(res.json.mock.calls[0][0].data.permissions).toEqual(expect.arrayContaining([
      'view_dashboard', 'manage_flights', 'manage_hotels', 'view_ai_insights', 'manage_careers',
    ]));
  });

  it('exposes Settings access to Super Admins', async () => {
    const { req, res, next } = buildReqRes({
      user: { id: 'root-1', role: 'superAdmin', isSuperAdmin: true },
    });

    await getAvailablePermissions(req, res, next);

    expect(res.json.mock.calls[0][0].data.permissions).toContain('manage_settings');
  });

  it('exposes AI settings access to Super Admins', async () => {
    const { req, res, next } = buildReqRes({
      user: { id: 'root-1', role: 'superAdmin', isSuperAdmin: true },
    });

    await getAvailablePermissions(req, res, next);

    expect(res.json.mock.calls[0][0].data.permissions).toContain('manage_ai_settings');
  });
});

describe('getSuperAdminInfo', () => {
  it('returns the acting user', async () => {
    mockFindUnique.mockResolvedValue({ id: ACTOR.id, role: 'superAdmin', password: 'hash' });
    const { req, res, next } = buildReqRes();

    await getSuperAdminInfo(req, res, next);

    expect(res.json.mock.calls[0][0].data.user.password).toBeUndefined();
  });
});

describe('listSuperAdmins', () => {
  it('lists only superAdmin-role users', async () => {
    mockFindMany.mockResolvedValue([{ id: ID, role: 'superAdmin' }]);
    const { req, res, next } = buildReqRes();

    await listSuperAdmins(req, res, next);

    expect(mockFindMany).toHaveBeenCalledWith({ where: { role: 'superAdmin' } });
  });
});

describe('promoteSuperAdmin', () => {
  it('sets role and isSuperAdmin flag', async () => {
    mockUpdate.mockResolvedValue({ id: ID, role: 'superAdmin', isSuperAdmin: true });
    const { req, res, next } = buildReqRes({ body: { userId: ID } });

    await promoteSuperAdmin(req, res, next);

    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: ID }, data: { role: 'superAdmin', isSuperAdmin: true } });
  });

  it('rejects a non-UUID userId', async () => {
    const { req, res, next } = buildReqRes({ body: { userId: 'nope' } });

    await promoteSuperAdmin(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });
});

describe('demoteSuperAdmin', () => {
  it('reverts role and isSuperAdmin flag', async () => {
    mockUpdate.mockResolvedValue({ id: ID, role: 'admin', isSuperAdmin: false });
    const { req, res, next } = buildReqRes({ body: { userId: ID } });

    await demoteSuperAdmin(req, res, next);

    expect(mockUpdate).toHaveBeenCalledWith({ where: { id: ID }, data: { role: 'admin', isSuperAdmin: false } });
  });
});

describe('admin accounts are super-admin only', () => {
  it('refuses a regular admin with manage_admins changing another admin with 403', async () => {
    mockFindUnique.mockResolvedValue({ id: ID, role: 'admin', permissions: [] });
    const { req, res, next } = buildReqRes({ params: { id: ID }, body: { permissions: ['manage_leads'] } });

    await updateAdminPermissions(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it('refuses a regular admin with manage_admins creating an admin with 403', async () => {
    const { req, res, next } = buildReqRes({ body: { name: 'New Admin', email: 'newadmin@test.com', role: 'admin' } });

    await createStaff(req, res, next);

    expect(mockCreate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it('refuses a regular admin disabling another admin with 403', async () => {
    mockFindUnique.mockResolvedValue({ id: ID, role: 'admin' });
    const { req, res, next } = buildReqRes({ params: { id: ID }, body: { isActive: false } });

    await updateUserStatus(req, res, next);

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it('refuses a regular admin deleting another admin with 403', async () => {
    mockFindUnique.mockResolvedValue({ id: ID, role: 'admin' });
    const { req, res, next } = buildReqRes({ params: { id: ID } });

    await deleteUser(req, res, next);

    expect(mockDelete).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });
});
