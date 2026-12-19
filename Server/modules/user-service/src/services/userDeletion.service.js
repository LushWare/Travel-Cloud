import prisma from '../db/client.js';
import AppError from '../utils/appError.js';
import { assertCanManageAccount, isSuperAdminAccount } from './staffAccess.service.js';

const SUPER_ADMIN_WHERE = { OR: [{ role: 'superAdmin' }, { isSuperAdmin: true }] };

export async function deleteUserAccount(actor, id) {
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new AppError('User not found', 404);

  if (actor?.id === target.id) throw new AppError('You cannot delete your own account', 403);

  if (isSuperAdminAccount(target)) {
    if (!isSuperAdminAccount(actor)) throw new AppError('Only a super admin can delete a super admin', 403);
    const superAdmins = await prisma.user.count({ where: SUPER_ADMIN_WHERE });
    if (superAdmins <= 1) throw new AppError('The last super admin cannot be deleted', 403);
  } else {
    assertCanManageAccount(actor, target);
  }

  await prisma.user.delete({ where: { id } });
}
