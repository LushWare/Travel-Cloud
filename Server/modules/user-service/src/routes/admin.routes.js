import express from 'express';
import { requireAuth, authorize } from '../middleware/auth.js';
import {
  getDashboardStats, getAllUsers, getUserById, updateUserStatus, resetUserPassword,
  updateUser, deleteUser, updateAdminPermissions, getAdminPermissions,
  getAvailablePermissions, promoteSuperAdmin, demoteSuperAdmin, getSuperAdminInfo,
  listSuperAdmins, createStaff, getSettings, updateSettings, getInternalOrganizationSettings,
  getInternalAiSettings, getOrganizationBranding, getPricingDefaults,
} from '../controllers/admin.controller.js';
import {
  getPolicyDocuments, getPolicyDocument, postPolicyDocument, putPolicyDocument,
  deletePolicyDocumentHandler, getInternalPolicyDocuments,
} from '../controllers/policyDocuments.controller.js';

const router = express.Router();

// Service-to-service (token-authenticated, not user auth) — must be registered
// before the requireAuth/authorize gate below. Consumed by billing-service for
// quotation/invoice generation; never reached through the gateway since callers
// hit user-service's own port directly (see Services/billing-service/src/config/orgSettings.js).
router.get('/internal/organization-settings', (req, res, next) => {
  const token = req.headers['x-internal-token'];
  if (!token || token !== globalThis.__monolithEnv["user-service"].INTERNAL_SERVICE_KEY) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  next();
}, getInternalOrganizationSettings);

router.get('/internal/ai-settings', (req, res, next) => {
  const token = req.headers['x-internal-token'];
  if (!token || token !== globalThis.__monolithEnv["user-service"].INTERNAL_SERVICE_KEY) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  next();
}, getInternalAiSettings);

// Service-to-service (token-authenticated) — consumed by package-service's
// trip-planning wizard; see getInternalOrganizationSettings above for the
// same convention.
router.get('/internal/policy-documents', (req, res, next) => {
  const token = req.headers['x-internal-token'];
  if (!token || token !== globalThis.__monolithEnv["user-service"].INTERNAL_SERVICE_KEY) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  next();
}, getInternalPolicyDocuments);

// Any logged-in Management user — see getOrganizationBranding for why this
// isn't behind the admin/superAdmin gate below.
router.get('/organization-branding', requireAuth, getOrganizationBranding);
router.get('/pricing-defaults', requireAuth, authorize('admin', 'superAdmin', 'salesRep'), getPricingDefaults);

router.use(requireAuth, authorize('admin', 'superAdmin'));

router.get('/stats', getDashboardStats);
router.get('/settings', getSettings);
router.put('/settings', updateSettings);

router.route('/policy-documents').get(getPolicyDocuments).post(postPolicyDocument);
router.route('/policy-documents/:id').get(getPolicyDocument).put(putPolicyDocument).delete(deletePolicyDocumentHandler);
router.get('/permissions/available', getAvailablePermissions);

router.route('/users').get(getAllUsers).post(createStaff);
router.route('/users/:id').get(getUserById).put(updateUser).delete(deleteUser);
router.patch('/users/:id/status', updateUserStatus);
router.post('/users/:id/reset-password', resetUserPassword);
router.route('/users/:id/permissions').get(getAdminPermissions).patch(updateAdminPermissions);

router.use(authorize('superAdmin'));
router.get('/super/info', getSuperAdminInfo);
router.get('/super/list', listSuperAdmins);
router.post('/super/promote', promoteSuperAdmin);
router.post('/super/demote', demoteSuperAdmin);

export default router;
