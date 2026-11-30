import { z } from 'zod';

// Valid permission strings — same list the service layer has always
// enforced via .filter(); now the single source of truth other validators
// import from, instead of each controller keeping its own copy.
export const AVAILABLE_PERMISSIONS = [
  'manage_users', 'manage_sales_reps', 'manage_vendors', 'manage_admins',
  'view_reports', 'manage_billing', 'view_billing', 'manage_leads', 'manage_packages', 'manage_ai_settings',
  // Page access for regular admins (enforced in the gateway's adminPermissionGate).
  'view_dashboard', 'manage_flights', 'manage_hotels', 'view_ai_insights', 'manage_careers',
  // Every Settings tab except AI Features (which is manage_ai_settings).
  'manage_settings',
];

export const USER_ROLES = ['customer', 'salesRep', 'vendor', 'admin', 'superAdmin'];
export const SERVICE_TYPES = ['hotel', 'transport', 'activity', 'restaurant', 'guide', 'other'];
export const VENDOR_STATUSES = ['pending_verification', 'verified', 'suspended', 'rejected'];

export const idParamSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, 'id must be a valid UUID'),
});

export const permissionsField = z.array(z.enum(AVAILABLE_PERMISSIONS)).optional();

export const nameField = z.string().trim().min(1, 'name is required').max(50, 'name cannot exceed 50 characters');
export const emailField = z.string().trim().toLowerCase().email('email must be a valid email address').max(255);
export const phoneField = z.string().trim().max(30).optional().nullable();
export const passwordField = z.string().min(6, 'password must be at least 6 characters').max(128);

export function formatZodError(error) {
  return error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
}
