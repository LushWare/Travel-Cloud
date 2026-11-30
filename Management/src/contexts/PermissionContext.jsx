import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useAuth } from './AuthContext';
import api from '../services/api';

const PermissionContext = createContext();

/**
 * Available permissions in the system
 */
export const PERMISSION_LIST = {
  MANAGE_USERS: 'manage_users',
  MANAGE_SALES_REPS: 'manage_sales_reps',
  MANAGE_VENDORS: 'manage_vendors',
  MANAGE_ADMINS: 'manage_admins',
  VIEW_REPORTS: 'view_reports',
  MANAGE_BILLING: 'manage_billing',
  VIEW_BILLING: 'view_billing',
  MANAGE_LEADS: 'manage_leads',
  MANAGE_PACKAGES: 'manage_packages',
  MANAGE_AI_SETTINGS: 'manage_ai_settings',
  VIEW_DASHBOARD: 'view_dashboard',
  MANAGE_FLIGHTS: 'manage_flights',
  MANAGE_HOTELS: 'manage_hotels',
  VIEW_AI_INSIGHTS: 'view_ai_insights',
  MANAGE_CAREERS: 'manage_careers',
  MANAGE_SETTINGS: 'manage_settings',
};

/**
 * Permission metadata - describes what each permission allows
 */
export const PERMISSION_METADATA = {
  [PERMISSION_LIST.MANAGE_USERS]: {
    id: 'manage_users',
    label: 'Manage Website Users',
    category: 'Users',
    description: 'Create, edit, and manage customer accounts',
  },
  [PERMISSION_LIST.MANAGE_SALES_REPS]: {
    id: 'manage_sales_reps',
    label: 'Manage Sales Reps',
    category: 'Staff',
    description: 'Manage sales representatives and their assignments',
  },
  [PERMISSION_LIST.MANAGE_VENDORS]: {
    id: 'manage_vendors',
    label: 'Manage Vendors',
    category: 'Partners',
    description: 'Manage vendor partnerships and services',
  },
  [PERMISSION_LIST.MANAGE_ADMINS]: {
    id: 'manage_admins',
    label: 'Manage Admins',
    category: 'System',
    description: 'Create and manage administrator accounts',
  },
  [PERMISSION_LIST.VIEW_REPORTS]: {
    id: 'view_reports',
    label: 'View Analytics & Reports',
    category: 'Analytics',
    description: 'Open the Analytics page and export reports',
  },
  [PERMISSION_LIST.MANAGE_BILLING]: {
    id: 'manage_billing',
    label: 'Manage Billing',
    category: 'Finance',
    description: 'Handle billing and payment operations',
  },
  [PERMISSION_LIST.VIEW_BILLING]: {
    id: 'view_billing',
    label: 'View Billing',
    category: 'Finance',
    description: 'View billing documents for assigned leads (read-only)',
  },
  [PERMISSION_LIST.MANAGE_LEADS]: {
    id: 'manage_leads',
    label: 'Manage Leads',
    category: 'Sales',
    description: 'Manage sales leads and lead assignments',
  },
  [PERMISSION_LIST.MANAGE_PACKAGES]: {
    id: 'manage_packages',
    label: 'Manage Packages',
    category: 'Travel',
    description: 'Manage travel packages and itineraries',
  },
  [PERMISSION_LIST.MANAGE_AI_SETTINGS]: {
    id: 'manage_ai_settings',
    label: 'Manage AI Settings',
    category: 'System',
    description: 'Open Settings with only the AI Features tab',
  },
  [PERMISSION_LIST.VIEW_DASHBOARD]: {
    id: 'view_dashboard',
    label: 'View Dashboard',
    category: 'Pages',
    description: 'Open the Dashboard home page',
  },
  [PERMISSION_LIST.MANAGE_FLIGHTS]: {
    id: 'manage_flights',
    label: 'Manage Flights',
    category: 'Travel',
    description: 'Open the Flights page and all flight bookings',
  },
  [PERMISSION_LIST.MANAGE_HOTELS]: {
    id: 'manage_hotels',
    label: 'Manage Hotels',
    category: 'Travel',
    description: 'Open the Hotels page and all hotel bookings',
  },
  [PERMISSION_LIST.VIEW_AI_INSIGHTS]: {
    id: 'view_ai_insights',
    label: 'View AI Insights',
    category: 'Analytics',
    description: 'Open AI Insights and see AI recommendations on every page',
  },
  [PERMISSION_LIST.MANAGE_CAREERS]: {
    id: 'manage_careers',
    label: 'Manage Careers',
    category: 'Pages',
    description: 'Manage job vacancies and applications',
  },
  [PERMISSION_LIST.MANAGE_SETTINGS]: {
    id: 'manage_settings',
    label: 'Manage Settings',
    category: 'System',
    description: 'Open every Settings tab except AI Features',
  },
};

export const PermissionProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [permissions, setPermissions] = useState([]);
  const [availablePermissions, setAvailablePermissions] = useState([]);
  const [loading, setLoading] = useState(false);


  /**
   * Fetch available permissions from backend
   */
  const fetchAvailablePermissions = useCallback(async () => {
    try {
      // Only fetch for admin and superAdmin users
      if (user?.role !== 'admin' && user?.role !== 'superAdmin') {
        return;
      }

      const response = await api.get('/admin/permissions/available');
      if (response?.data?.permissions) {
        setAvailablePermissions(response.data.permissions);
      }
    } catch (error) {
      console.error('Failed to fetch available permissions:', error);
    }
  }, [user?.role]);

  /**
   * Load user's permissions on mount or when user changes
   */
  useEffect(() => {
    if (isAuthenticated && user) {
      // If user has permissions, set them
      if (user.permissions && Array.isArray(user.permissions)) {
        setPermissions(user.permissions);
      } else {
        setPermissions([]);
      }

      // Fetch all available permissions
      fetchAvailablePermissions();
    } else {
      setPermissions([]);
    }
  }, [isAuthenticated, user, fetchAvailablePermissions]);

  /**
   * Check if user has a specific permission
   * @param {string} permissionId - The permission to check
   * @returns {boolean} True if user has the permission
   */
  const hasPermission = useCallback(
    (permissionId) => {
      // FIXED: Check both role AND isSuperAdmin flag for proper role verification
      if (user?.role === 'superAdmin' && user?.isSuperAdmin === true) {
        return true;
      }

      // Check if permission exists in user's permissions array
      return permissions.includes(permissionId);
    },
    [user, permissions]
  );

  /**
   * Check if user has ALL of the specified permissions
   * @param {string[]} permissionIds - Array of permissions to check
   * @returns {boolean} True if user has all permissions
   */
  const hasAllPermissions = useCallback(
    (permissionIds) => {
      if (!Array.isArray(permissionIds)) {
        return false;
      }

      // FIXED: Check both role AND isSuperAdmin flag for proper role verification
      if (user?.role === 'superAdmin' && user?.isSuperAdmin === true) {
        return true;
      }

      return permissionIds.every((perm) => permissions.includes(perm));
    },
    [user, permissions]
  );

  /**
   * Check if user has ANY of the specified permissions
   * @param {string[]} permissionIds - Array of permissions to check
   * @returns {boolean} True if user has any of the permissions
   */
  const hasAnyPermission = useCallback(
    (permissionIds) => {
      if (!Array.isArray(permissionIds)) {
        return false;
      }

      // FIXED: Check both role AND isSuperAdmin flag for proper role verification
      if (user?.role === 'superAdmin' && user?.isSuperAdmin === true) {
        return true;
      }

      return permissionIds.some((perm) => permissions.includes(perm));
    },
    [user, permissions]
  );

  /**
   * Get user's accessible roles based on permissions
   * @returns {string[]} Array of role names user can manage
   */
  const getAccessibleRoles = useCallback(() => {
    // FIXED: Check both role AND isSuperAdmin flag for proper role verification
    if (user?.role === 'superAdmin' && user?.isSuperAdmin === true) {
      return ['customer', 'salesRep', 'vendor', 'admin'];
    }

    const roles = [];
    if (hasPermission(PERMISSION_LIST.MANAGE_USERS)) roles.push('customer');
    if (hasPermission(PERMISSION_LIST.MANAGE_SALES_REPS)) roles.push('salesRep');
    if (hasPermission(PERMISSION_LIST.MANAGE_VENDORS)) roles.push('vendor');
    if (hasPermission(PERMISSION_LIST.MANAGE_ADMINS)) roles.push('admin');

    return roles;
  }, [user, hasPermission]);

  /**
   * Check if user can manage a specific role
   * @param {string} roleName - The role to check (customer, salesRep, vendor, admin)
   * @returns {boolean} True if user can manage this role
   */
  const canManageRole = useCallback(
    (roleName) => {
      const rolePermissionMap = {
        customer: PERMISSION_LIST.MANAGE_USERS,
        salesRep: PERMISSION_LIST.MANAGE_SALES_REPS,
        vendor: PERMISSION_LIST.MANAGE_VENDORS,
        admin: PERMISSION_LIST.MANAGE_ADMINS,
      };

      const requiredPermission = rolePermissionMap[roleName];
      return requiredPermission ? hasPermission(requiredPermission) : false;
    },
    [hasPermission]
  );

  /**
   * Get human-readable label for a permission
   * @param {string} permissionId - The permission ID
   * @returns {string} The permission label
   */
  const getPermissionLabel = useCallback((permissionId) => {
    return PERMISSION_METADATA[permissionId]?.label || permissionId;
  }, []);

  /**
   * Get all accessible permissions (those the user has)
   * @returns {Array} Array of permission metadata objects
   */
  const getAccessiblePermissions = useCallback(() => {
    return permissions
      .map((permId) => PERMISSION_METADATA[permId])
      .filter(Boolean);
  }, [permissions]);

  const value = {
    // Data
    permissions,
    availablePermissions,
    loading,
    isSuperAdmin: user?.role === 'superAdmin' || user?.isSuperAdmin === true,

    // Permission checks
    hasPermission,
    hasAllPermissions,
    hasAnyPermission,
    canManageRole,
    getAccessibleRoles,
    getPermissionLabel,
    getAccessiblePermissions,
  };

  return (
    <PermissionContext.Provider value={value}>
      {children}
    </PermissionContext.Provider>
  );
};

/**
 * Hook to use permission context
 */
export const usePermission = () => {
  const context = useContext(PermissionContext);
  if (!context) {
    throw new Error('usePermission must be used within a PermissionProvider');
  }
  return context;
};

export default PermissionContext;
