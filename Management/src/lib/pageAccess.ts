export interface AccessUser {
  role?: string;
  isSuperAdmin?: boolean;
  permissions?: string[];
}

export const ADMIN_PAGE_PERMISSIONS = {
  dashboard: ['view_dashboard'],
  leads: ['manage_leads'],
  packages: ['manage_packages'],
  billing: ['manage_billing', 'view_billing'],
  users: ['manage_users', 'manage_sales_reps', 'manage_vendors', 'manage_admins'],
  flights: ['manage_flights'],
  hotels: ['manage_hotels'],
  aiInsights: ['view_ai_insights'],
  analytics: ['view_reports'],
  careers: ['manage_careers'],
  settings: ['manage_settings', 'manage_ai_settings'],
} as const;

export const isFullAccessUser = (user?: AccessUser | null): boolean =>
  user?.role === 'superAdmin' || user?.isSuperAdmin === true;

export type PermissionCheck = (permission: string) => boolean;

const ownPermissions = (user: AccessUser | null | undefined): PermissionCheck =>
  (permission) => Boolean(user?.permissions?.includes(permission));

export const adminPageAllowed = (
  user: AccessUser | null | undefined,
  permissions: string | readonly string[],
  has: PermissionCheck = ownPermissions(user),
): boolean => {
  if (isFullAccessUser(user) || user?.role !== 'admin') return true;
  return (typeof permissions === 'string' ? [permissions] : permissions).some(has);
};

/**
 * `general`: every Settings tab except AI Features (manage_settings).
 * `ai`: the AI Features tab (manage_ai_settings).
 */
export const getSettingsAccess = (
  user?: AccessUser | null,
  has: PermissionCheck = ownPermissions(user),
) => {
  const full = isFullAccessUser(user);
  const isAdmin = user?.role === 'admin';
  return {
    general: full || (isAdmin && has('manage_settings')),
    ai: full || (isAdmin && has('manage_ai_settings')),
  };
};
