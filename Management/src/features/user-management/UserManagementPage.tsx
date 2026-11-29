import { useEffect, useState, useMemo, type ComponentType } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, Shield, UserCheck, Building2, Lock } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminManagement } from './components/AdminManagement';
import { SalesRepManagement } from './components/SalesRepManagement';
import { VendorManagement } from './components/VendorManagement';
import { WebsiteUsersManagement } from './components/WebsiteUsersManagement';
import { usePermission } from '../../contexts/PermissionContext';
import PageHeader from '@/components/PageHeader';
import RecommendationStrip from '@/features/recommendations/RecommendationStrip';

interface ManagementTab {
  id: string;
  label: string;
  shortLabel: string;
  icon: ComponentType<{ className?: string }>;
  description: string;
  requiredPermission: string;
  component: ComponentType;
}

/**
 * UserManagementPage
 * Left sidebar navigation (desktop) / horizontal tab strip (mobile) over
 * the four user-management sections.
 */
const UserManagementPage = () => {
  const permission = usePermission();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<string | null>(() => searchParams.get('tab'));
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(() => {
    const initialTab = searchParams.get('tab');
    return new Set(initialTab ? [initialTab] : []);
  });

  const allTabs: ManagementTab[] = [
    {
      id: 'admins',
      label: 'Administrators',
      shortLabel: 'Admins',
      icon: Shield,
      description: 'Manage system admins and their permissions',
      requiredPermission: 'manage_admins',
      component: AdminManagement,
    },
    {
      id: 'sales-reps',
      label: 'Sales Representatives',
      shortLabel: 'Sales Reps',
      icon: UserCheck,
      description: 'Sales team management and performance tracking',
      requiredPermission: 'manage_sales_reps',
      component: SalesRepManagement,
    },
    {
      id: 'vendors',
      label: 'Vendor Partners',
      shortLabel: 'Vendors',
      icon: Building2,
      description: 'Hotels, agents, and service providers',
      requiredPermission: 'manage_vendors',
      component: VendorManagement,
    },
    {
      id: 'website-users',
      label: 'Website Users',
      shortLabel: 'Customers',
      icon: Users,
      description: 'Platform customers and their bookings',
      requiredPermission: 'manage_users',
      component: WebsiteUsersManagement,
    },
  ];

  const accessibleTabs = useMemo(() => {
    return allTabs.filter((tab) => permission.hasPermission(tab.requiredPermission));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permission]);

  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab && accessibleTabs.some((tab) => tab.id === requestedTab)) {
      if (requestedTab !== activeTab) setActiveTab(requestedTab);
      return;
    }
    if (!accessibleTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(accessibleTabs[0]?.id ?? null);
    }
  }, [activeTab, accessibleTabs, searchParams]);

  const currentActiveTab = useMemo(() => {
    if (!activeTab && accessibleTabs.length > 0) {
      return accessibleTabs[0].id;
    }
    return activeTab || null;
  }, [activeTab, accessibleTabs]);

  useEffect(() => {
    if (currentActiveTab) {
      setVisitedTabs((visited) => {
        if (visited.has(currentActiveTab)) return visited;
        return new Set(visited).add(currentActiveTab);
      });
    }
  }, [currentActiveTab]);

  const handleTabChange = (tabId: string) => {
    const tab = accessibleTabs.find((t) => t.id === tabId);
    if (tab && permission.hasPermission(tab.requiredPermission)) {
      setActiveTab(tabId);
      setSearchParams({ tab: tabId });
    }
  };

  const currentTab = allTabs.find((t) => t.id === currentActiveTab);

  const renderContent = () => {
    if (!accessibleTabs.some((tab) => tab.id === currentActiveTab)) {
      return (
        <div className="flex h-[60vh] flex-col items-center justify-center text-center">
          <div className="mb-6 flex size-20 items-center justify-center rounded-full bg-muted">
            <Lock className="size-10 text-muted-foreground" />
          </div>
          <h3 className="mb-2 font-heading text-xl font-semibold text-foreground">Access Restricted</h3>
          <p className="max-w-md text-muted-foreground">
            You don't have permission to access any user management sections. Contact your administrator for access.
          </p>
        </div>
      );
    }

    return accessibleTabs
      .filter((tab) => tab.id === currentActiveTab || visitedTabs.has(tab.id))
      .map(({ id, component: Component }) => (
        <div key={id} hidden={id !== currentActiveTab} aria-hidden={id !== currentActiveTab}>
          <Component />
        </div>
      ));
  };

  return (
    <div className="min-h-screen bg-background">
      <PageHeader title="User Management" subtitle={currentTab?.description} />
      <RecommendationStrip module="users" />

      {accessibleTabs.length > 0 ? (
        <nav aria-label="User management sections" className="border-b border-border bg-card px-4 py-3 sm:px-6 lg:px-8">
          <div className="scrollbar-hide min-w-0 overflow-x-auto">
            <Tabs
              value={currentActiveTab ?? undefined}
              onValueChange={(value) => handleTabChange(value as string)}
              className="w-fit"
            >
              <TabsList className="w-max justify-start">
                {accessibleTabs.map((tab) => {
                  const TabIcon = tab.icon;
                  return (
                    <TabsTrigger key={tab.id} value={tab.id} className="flex-none gap-2 px-3">
                      <TabIcon className="size-4" />
                      {tab.shortLabel}
                      <span className="sr-only">{tab.label}</span>
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
          </div>
        </nav>
      ) : (
        <div className="border-b border-border px-4 py-3 text-sm text-muted-foreground">No sections available</div>
      )}

      <main className="min-w-0 flex-1 p-4 sm:p-5 lg:p-6">{renderContent()}</main>
    </div>
  );
};

export default UserManagementPage;
