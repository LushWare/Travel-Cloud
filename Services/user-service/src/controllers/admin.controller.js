import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { OrganizationSettingsUpdate } from '@travel-crm/contracts';
import prisma from '../db/client.js';
import AppError from '../utils/appError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { getOrCreateSingleton, updateSingleton } from '../services/organizationSettings.service.js';
import { deleteUserAccount } from '../services/userDeletion.service.js';
import { sendStaffInvitationSafely } from '../utils/staffInvitationEmail.js';
import {
  SUPER_ADMIN_GRANTED_PERMISSIONS, assertPermissionAssignment, assertCanManageAccount,
  loadManageableAccount, loadViewableAccount, scopeUserListWhere,
} from '../services/staffAccess.service.js';
import { idParamSchema, formatZodError, AVAILABLE_PERMISSIONS } from '../validators/common.js';
import {
  createStaffSchema, updateUserSchema, updateUserStatusSchema, updateAdminPermissionsSchema,
  listUsersQuerySchema, promoteSuperAdminSchema, demoteSuperAdminSchema,
} from '../validators/admin.validator.js';

const safeUser = (u) => { if (!u) return null; const { password, ...r } = u; return r; };
const AI_SETTINGS_PERMISSION = 'manage_ai_settings';
const SETTINGS_PERMISSION = 'manage_settings';
const isSuperAdmin = (user) => user?.isSuperAdmin === true || user?.role === 'superAdmin';
const hasAdminPermission = (user, permission) =>
  user?.role === 'admin' && Array.isArray(user?.permissions) && user.permissions.includes(permission);

function parseOrThrow(schema, value) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError(formatZodError(parsed.error), 400);
  return parsed.data;
}

export const getDashboardStats = asyncHandler(async (req, res) => {
  const [total, byRole, active, recentUsers] = await Promise.all([
    prisma.user.count(),
    prisma.user.groupBy({ by: ['role'], _count: true }),
    prisma.user.count({ where: { isActive: true } }),
    prisma.user.findMany({ orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, name: true, email: true, role: true, createdAt: true } }),
  ]);
  res.json({ status: 'success', data: { total, active, inactive: total - active, byRole, recentUsers } });
});

export const getAllUsers = asyncHandler(async (req, res) => {
  const { page = 1, limit = 10, role, search, isActive } = parseOrThrow(listUsersQuerySchema, req.query);
  let where = {};
  if (role) where.role = role;
  if (isActive !== undefined) where.isActive = isActive === 'true';
  if (search) where.OR = [
    { name: { contains: search, mode: 'insensitive' } },
    { email: { contains: search, mode: 'insensitive' } },
  ];
  where = scopeUserListWhere(req.user, where, role);
  const skip = (page - 1) * limit;
  const [users, total] = await Promise.all([
    prisma.user.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
    prisma.user.count({ where }),
  ]);
  res.json({ status: 'success', data: users.map(safeUser), pagination: { total, page, limit, pages: Math.ceil(total / limit) } });
});

export const getUserById = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  const user = await loadViewableAccount(req.user, id, { include: { vendorProfile: true } });
  res.json({ status: 'success', data: { user: safeUser(user) } });
});

export const createStaff = asyncHandler(async (req, res) => {
  const { name, email, phone, role, permissions = [] } = parseOrThrow(createStaffSchema, req.body);
  assertCanManageAccount(req.user, role);
  assertPermissionAssignment(req.user, role, [], permissions);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new AppError('User with this email already exists', 400);

  const tempPassword = crypto.randomBytes(8).toString('hex');
  const hashedPassword = await bcrypt.hash(tempPassword, 12);

  const user = await prisma.user.create({
    data: {
      name, email, phone: phone || null,
      password: hashedPassword, role,
      permissions: permissions.filter((p) => AVAILABLE_PERMISSIONS.includes(p)),
      createdById: req.user.id,
      isTempPassword: true, mustChangePassword: true,
    },
  });
  const invitationSent = await sendStaffInvitationSafely({
    email, name, tempPassword, role, requestId: req.requestId,
  });

  res.status(201).json({ status: 'success', message: 'Staff created', data: { user: safeUser(user), tempPassword, invitationSent } });
});

export const updateUser = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  const { name, email, phone, role, isActive, permissions } = parseOrThrow(updateUserSchema, req.body);
  const existing = await loadManageableAccount(req.user, id);
  if (role) assertCanManageAccount(req.user, role);
  if (permissions !== undefined || role !== undefined) {
    assertPermissionAssignment(req.user, role || existing.role, existing.permissions || [], permissions || existing.permissions || []);
  }
  if (email) {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && existing.id !== id) throw new AppError('User with this email already exists', 400);
  }
  const user = await prisma.user.update({
    where: { id },
    data: {
      ...(name && { name }), ...(email && { email }), ...(phone !== undefined && { phone }),
      ...(role && { role }), ...(isActive !== undefined && { isActive }),
      ...(permissions && { permissions: permissions.filter((p) => AVAILABLE_PERMISSIONS.includes(p)) }),
    },
  });
  res.json({ status: 'success', data: { user: safeUser(user) } });
});

export const deleteUser = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  await deleteUserAccount(req.user, id);
  res.json({ status: 'success', data: {} });
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  const { isActive } = parseOrThrow(updateUserStatusSchema, req.body);
  await loadManageableAccount(req.user, id);
  const user = await prisma.user.update({ where: { id }, data: { isActive } });
  res.json({ status: 'success', data: { user: safeUser(user) } });
});

export const resetUserPassword = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  await loadManageableAccount(req.user, id);
  const tempPassword = crypto.randomBytes(8).toString('hex');
  const hashed = await bcrypt.hash(tempPassword, 12);
  await prisma.user.update({
    where: { id },
    data: { password: hashed, isTempPassword: true, mustChangePassword: true },
  });
  res.json({ status: 'success', message: 'Password reset', data: { tempPassword } });
});

export const getAdminPermissions = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  const user = await loadViewableAccount(req.user, id);
  res.json({ status: 'success', data: { permissions: user.permissions, role: user.role } });
});

export const updateAdminPermissions = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  const { permissions } = parseOrThrow(updateAdminPermissionsSchema, req.body);
  const existing = await loadManageableAccount(req.user, id);
  assertPermissionAssignment(req.user, existing.role, existing.permissions || [], permissions);
  const user = await prisma.user.update({
    where: { id },
    data: { permissions },
  });
  res.json({ status: 'success', data: { user: safeUser(user) } });
});

export const getAvailablePermissions = asyncHandler(async (req, res) => {
  const superAdminOnly = SUPER_ADMIN_GRANTED_PERMISSIONS.map(({ id }) => id);
  const permissions = isSuperAdmin(req.user)
    ? AVAILABLE_PERMISSIONS
    : AVAILABLE_PERMISSIONS.filter((permission) => !superAdminOnly.includes(permission));
  res.json({ status: 'success', data: { permissions } });
});

export const getSuperAdminInfo = asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  res.json({ status: 'success', data: { user: safeUser(user) } });
});

export const listSuperAdmins = asyncHandler(async (req, res) => {
  const users = await prisma.user.findMany({ where: { role: 'superAdmin' } });
  res.json({ status: 'success', data: users.map(safeUser) });
});

export const promoteSuperAdmin = asyncHandler(async (req, res) => {
  const { userId } = parseOrThrow(promoteSuperAdminSchema, req.body);
  const user = await prisma.user.update({
    where: { id: userId },
    data: { role: 'superAdmin', isSuperAdmin: true },
  });
  res.json({ status: 'success', message: 'User promoted to superAdmin', data: { user: safeUser(user) } });
});

export const demoteSuperAdmin = asyncHandler(async (req, res) => {
  const { userId } = parseOrThrow(demoteSuperAdminSchema, req.body);
  const user = await prisma.user.update({
    where: { id: userId },
    data: { role: 'admin', isSuperAdmin: false },
  });
  res.json({ status: 'success', message: 'SuperAdmin demoted to admin', data: { user: safeUser(user) } });
});

// Two independent grants: manage_settings covers every tab except AI Features,
// manage_ai_settings covers only AI Features. A super admin has both.
const getSettingsAccess = (user) => {
  const superAdmin = isSuperAdmin(user);
  return {
    general: superAdmin || hasAdminPermission(user, SETTINGS_PERMISSION),
    ai: superAdmin || hasAdminPermission(user, AI_SETTINGS_PERMISSION),
  };
};

// aiEnabled is also public through /ai/status, so it is always readable here.
const visibleSettings = (settings, access) =>
  access.general ? settings : { aiEnabled: settings.aiEnabled };

export const getSettings = asyncHandler(async (req, res) => {
  const access = getSettingsAccess(req.user);
  if (!access.general && !access.ai) throw new AppError('Not authorized to access settings', 403);

  const settings = await getOrCreateSingleton();
  res.json({ status: 'success', data: { settings: visibleSettings(settings, access) } });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const access = getSettingsAccess(req.user);
  if (!access.general && !access.ai) throw new AppError('Not authorized to update settings', 403);

  const schema = access.general
    ? OrganizationSettingsUpdate
    : z.object({ aiEnabled: z.boolean() }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    const messages = parsed.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
    throw new AppError(messages, 400);
  }
  const data = { ...parsed.data };
  if (!access.ai && data.aiEnabled !== undefined) {
    throw new AppError('Not authorized to change AI settings', 403);
  }
  const settings = await updateSingleton(data, req.user.id);
  res.json({
    status: 'success',
    message: 'Settings updated',
    data: { settings: visibleSettings(settings, access) },
  });
});

export const getInternalAiSettings = asyncHandler(async (_req, res) => {
  const { aiEnabled } = await getOrCreateSingleton();
  res.json({ status: 'success', data: { aiEnabled } });
});

// Token-authenticated (see admin.routes.js) — includes bank details, unlike
// the public-facing surface this data would otherwise need on a customer site.
export const getInternalOrganizationSettings = asyncHandler(async (req, res) => {
  const settings = await getOrCreateSingleton();
  res.json({ status: 'success', data: { settings } });
});

// Staff building packages and quotes need the starting costs; customers never do.
export const getPricingDefaults = asyncHandler(async (req, res) => {
  const { pricingDefaults, defaultCurrency } = await getOrCreateSingleton();
  res.json({ status: 'success', data: { pricingDefaults: pricingDefaults || {}, currency: defaultCurrency } });
});

// Any logged-in Management user (not just admin/superAdmin) — the sidebar
// shows the company name/logo to every role, and salesRep needs the invoice
// payment terms/instructions defaults to prefill the invoice dialog. Narrow,
// display-only subset: no bank details, no quotation config, nothing an
// admin edits via /settings that isn't also mailed straight to customers.
export const getOrganizationBranding = asyncHandler(async (req, res) => {
  const { companyName, companyShortName, tagline, logoUrl, invoicePaymentTerms, invoicePaymentInstructions } = await getOrCreateSingleton();
  res.json({
    status: 'success',
    data: { branding: { companyName, companyShortName, tagline, logoUrl, invoicePaymentTerms, invoicePaymentInstructions } },
  });
});
