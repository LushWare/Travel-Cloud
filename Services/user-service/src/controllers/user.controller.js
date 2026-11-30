import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import prisma from '../db/client.js';
import AppError from '../utils/appError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { idParamSchema, formatZodError } from '../validators/common.js';
import { deleteUserAccount } from '../services/userDeletion.service.js';
import {
  assertCanManageAccount, assertPermissionAssignment, loadManageableAccount, loadViewableAccount,
  scopeUserListWhere, viewableRoles,
} from '../services/staffAccess.service.js';
import {
  createUserSchema, updateUserSchema, updateCurrentUserProfileSchema,
  updateUserPasswordSchema, assignUserRoleSchema, listUsersQuerySchema,
} from '../validators/user.validator.js';
import { z } from 'zod';
import { USER_ROLES } from '../validators/common.js';

const roleParamSchema = z.object({ role: z.enum(USER_ROLES) });

const safeUser = (u) => {
  if (!u) return null;
  const { password, ...rest } = u;
  return rest;
};

function parseOrThrow(schema, value) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError(formatZodError(parsed.error), 400);
  return parsed.data;
}

export const getCurrentUserProfile = asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user.id }, include: { vendorProfile: true } });
  if (!user) throw new AppError('User not found', 404);
  res.json({ status: 'success', data: { user: safeUser(user) } });
});

export const updateCurrentUserProfile = asyncHandler(async (req, res) => {
  const { name, email, phone } = parseOrThrow(updateCurrentUserProfileSchema, req.body);
  let user;
  try {
    user = await prisma.user.update({
      where: { id: req.user.id },
      data: { ...(name && { name }), ...(email && { email }), ...(phone !== undefined && { phone }) },
    });
  } catch (error) {
    if (error.code === 'P2002') {
      throw new AppError('A user with this email already exists', 400);
    }
    throw error;
  }
  res.json({ status: 'success', message: 'Profile updated', data: { user: safeUser(user) } });
});

export const getAllUsers = asyncHandler(async (req, res) => {
  const { page = 1, limit = 10, role, search, isActive, ids } = parseOrThrow(listUsersQuerySchema, req.query);
  let where = {};
  if (role) where.role = role;
  if (isActive !== undefined) where.isActive = isActive === 'true';
  if (ids) where.id = { in: ids.split(',') };
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
    ];
  }
  where = scopeUserListWhere(req.user, where, role);
  const skip = (page - 1) * limit;
  const [users, total] = await Promise.all([
    prisma.user.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' }, include: { vendorProfile: true } }),
    prisma.user.count({ where }),
  ]);
  res.json({
    status: 'success',
    data: users.map(safeUser),
    pagination: { total, page, limit, pages: Math.ceil(total / limit) },
  });
});

export const getUser = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  const user = await loadViewableAccount(req.user, id, { include: { vendorProfile: true } });
  res.json({ status: 'success', data: { user: safeUser(user) } });
});

export const createUser = asyncHandler(async (req, res) => {
  const { name, email, phone, role, password } = parseOrThrow(createUserSchema, req.body);
  assertCanManageAccount(req.user, role);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new AppError('User with this email already exists', 400);

  const tempPassword = password || crypto.randomBytes(8).toString('hex');
  const hashedPassword = await bcrypt.hash(tempPassword, 12);

  const user = await prisma.user.create({
    data: {
      name,
      email,
      phone: phone || null,
      password: hashedPassword,
      role,
      createdById: req.user.id,
      isTempPassword: !password,
      mustChangePassword: !password,
    },
  });

  res.status(201).json({
    status: 'success',
    message: 'User created successfully',
    data: { user: safeUser(user), ...(!password && { tempPassword }) },
  });
});

export const updateUser = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  const { name, phone, role, isActive, permissions } = parseOrThrow(updateUserSchema, req.body);
  const existing = await loadManageableAccount(req.user, id);
  if (role) assertCanManageAccount(req.user, role);
  if (permissions !== undefined || role !== undefined) {
    assertPermissionAssignment(req.user, role || existing.role, existing.permissions || [], permissions || existing.permissions || []);
  }
  const user = await prisma.user.update({
    where: { id },
    data: {
      ...(name && { name }),
      ...(phone !== undefined && { phone }),
      ...(role && { role }),
      ...(isActive !== undefined && { isActive }),
      ...(permissions && { permissions }),
    },
  });
  res.json({ status: 'success', data: { user: safeUser(user) } });
});

export const updateUserPassword = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  const { password } = parseOrThrow(updateUserPasswordSchema, req.body);
  await loadManageableAccount(req.user, id);
  const hashed = await bcrypt.hash(password, 12);
  const user = await prisma.user.update({
    where: { id },
    data: { password: hashed, passwordChangedAt: new Date(), mustChangePassword: false, isTempPassword: false },
  });
  res.json({ status: 'success', message: 'Password updated', data: { user: safeUser(user) } });
});

export const deleteUser = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  await deleteUserAccount(req.user, id);
  res.json({ status: 'success', message: 'User deleted', data: {} });
});

export const toggleUserStatus = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  const user = await loadManageableAccount(req.user, id);
  const updated = await prisma.user.update({
    where: { id },
    data: { isActive: !user.isActive },
  });
  res.json({ status: 'success', message: `User ${updated.isActive ? 'activated' : 'deactivated'}`, data: { user: safeUser(updated) } });
});

export const getUsersByRole = asyncHandler(async (req, res) => {
  const { role } = parseOrThrow(roleParamSchema, req.params);
  const allowed = viewableRoles(req.user);
  if (allowed !== null && !allowed.includes(role)) throw new AppError("You don't have permission to manage this account", 403);
  const users = await prisma.user.findMany({
    where: { role },
    orderBy: { name: 'asc' },
  });
  res.json({ status: 'success', count: users.length, data: users.map(safeUser) });
});

export const assignUserRole = asyncHandler(async (req, res) => {
  const { id } = parseOrThrow(idParamSchema, req.params);
  const { role } = parseOrThrow(assignUserRoleSchema, req.body);
  await loadManageableAccount(req.user, id);
  assertCanManageAccount(req.user, role);
  const user = await prisma.user.update({ where: { id }, data: { role } });
  res.json({ status: 'success', message: 'Role updated', data: { user: safeUser(user) } });
});

export const getUserStats = asyncHandler(async (req, res) => {
  const [total, byRole, active] = await Promise.all([
    prisma.user.count(),
    prisma.user.groupBy({ by: ['role'], _count: true }),
    prisma.user.count({ where: { isActive: true } }),
  ]);
  res.json({ status: 'success', data: { total, active, inactive: total - active, byRole } });
});
