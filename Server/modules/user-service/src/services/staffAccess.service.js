import prisma from '../db/client.js';
import AppError from '../utils/appError.js';

export const ROLE_PERMISSION = {
  customer: 'manage_users',
  salesRep: 'manage_sales_reps',
  vendor: 'manage_vendors',
  admin: 'manage_admins',
};

const LEAD_ASSIGNEE_ROLES = ['salesRep', 'admin'];

export const isSuperAdminAccount = (user) => user?.isSuperAdmin === true || user?.role === 'superAdmin';

const grants = (actor, permission) => Array.isArray(actor?.permissions) && actor.permissions.includes(permission);

export function canManageAccount(actor, target) {
  if (isSuperAdminAccount(actor)) return true;
  if (actor?.role !== 'admin') return false;
  const account = typeof target === 'string' ? { role: target } : target;
  if (!account || isSuperAdminAccount(account) || account.role === 'admin') return false;
  const permission = ROLE_PERMISSION[account.role];
  return Boolean(permission) && grants(actor, permission);
}

export function canViewAccount(actor, target) {
  if (isSuperAdminAccount(actor)) return true;
  if (actor?.role !== 'admin') return false;
  const account = typeof target === 'string' ? { role: target } : target;
  const role = isSuperAdminAccount(account) ? 'admin' : account?.role;
  if (ROLE_PERMISSION[role] && grants(actor, ROLE_PERMISSION[role])) return true;
  return grants(actor, 'manage_leads') && LEAD_ASSIGNEE_ROLES.includes(role);
}

/** Roles a list request may return, or null when every role is allowed. */
export function viewableRoles(actor) {
  if (isSuperAdminAccount(actor)) return null;
  const roles = Object.keys(ROLE_PERMISSION).filter((role) => canViewAccount(actor, role));
  return roles.includes('admin') ? [...roles, 'superAdmin'] : roles;
}

const forbidden = () => new AppError("You don't have permission to manage this account", 403);

export function assertCanManageAccount(actor, target) {
  if (!canManageAccount(actor, target)) throw forbidden();
}

/**
 * Narrows a user-list `where` to the roles the actor may see.
 * A requested role the actor may not see is refused rather than silently emptied.
 */
export function scopeUserListWhere(actor, where, requestedRole) {
  const roles = viewableRoles(actor);
  if (roles === null) return where;
  if (requestedRole) {
    if (!roles.includes(requestedRole)) throw forbidden();
    return where;
  }
  if (roles.length === 0) throw forbidden();
  return { ...where, role: { in: roles } };
}

// Settings access is admin-only and only a super admin may grant or revoke it.
export const SUPER_ADMIN_GRANTED_PERMISSIONS = [
  { id: 'manage_ai_settings', name: 'AI settings' },
  { id: 'manage_settings', name: 'Settings' },
];

export function assertPermissionAssignment(actor, targetRole, currentPermissions = [], nextPermissions = []) {
  for (const { id, name } of SUPER_ADMIN_GRANTED_PERMISSIONS) {
    const currentlyGranted = currentPermissions.includes(id);
    const requested = nextPermissions.includes(id);
    if ((currentlyGranted || requested) && targetRole !== 'admin') {
      throw new AppError(`${name} permission can only be assigned to an admin`, 400);
    }
    if (!isSuperAdminAccount(actor) && currentlyGranted !== requested) {
      throw new AppError(`Only a super admin can change ${name} access`, 403);
    }
  }
}

/** Loads the target account and checks the actor may manage it. */
export async function loadManageableAccount(actor, id) {
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new AppError('User not found', 404);
  assertCanManageAccount(actor, target);
  return target;
}

/** Loads the target account and checks the actor may see it. */
export async function loadViewableAccount(actor, id, options = {}) {
  const target = await prisma.user.findUnique({ where: { id }, ...options });
  if (!target) throw new AppError('User not found', 404);
  if (!canViewAccount(actor, target)) throw forbidden();
  return target;
}
