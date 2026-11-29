import { useEffect, useState, type ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  LeadAnalytics,
  BillingAnalytics,
  UserAnalytics,
  PackageAnalytics,
  WebsiteAnalytics,
  MyPerformanceAnalytics,
} from '../features/analytics/components';
import {
  Users, DollarSign, Globe, Briefcase,
  TrendingUp, Zap
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSearchParams } from 'react-router-dom';

import PageHeader from '../components/PageHeader';
import RecommendationStrip from '@/features/recommendations/RecommendationStrip';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

// Package, Website, and User analytics are admin-only on the backend
// (company-wide data with no per-rep ownership) — hide them from salesRep
// instead of showing a tab that 403s.
const ADMIN_ONLY_TAB_IDS = ['itineraries', 'website', 'users'];

// "My Performance" is scoped to req.user.id server-side — meaningless for an
// admin account (which already has the org-wide salesrep-comparison view), so
// keep it salesRep-only rather than showing it to everyone.
const SALESREP_ONLY_TAB_IDS = ['my-performance'];

interface AnalyticsTab {
  id: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  component: ComponentType;
}

const Analytics = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'leads');
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(() => new Set());
  const allTabs: AnalyticsTab[] = [
    { id: 'leads', label: 'Lead Analytics', shortLabel: 'Leads', icon: TrendingUp, component: LeadAnalytics },
    { id: 'billing', label: 'Billing Analytics', shortLabel: 'Billing', icon: DollarSign, component: BillingAnalytics },
    { id: 'users', label: 'User Analytics', shortLabel: 'Users', icon: Users, component: UserAnalytics },
    { id: 'itineraries', label: 'Package Analytics', shortLabel: 'Packages', icon: Briefcase, component: PackageAnalytics },
    { id: 'website', label: 'Website Analytics', shortLabel: 'Website', icon: Globe, component: WebsiteAnalytics },
    { id: 'my-performance', label: 'My Performance', shortLabel: 'My Stats', icon: Zap, component: MyPerformanceAnalytics },
  ];

  const tabs = allTabs.filter((tab) => {
    if (user?.role === 'salesRep') return !ADMIN_ONLY_TAB_IDS.includes(tab.id);
    return !SALESREP_ONLY_TAB_IDS.includes(tab.id);
  });

  const activeTabData = tabs.find(t => t.id === activeTab) || tabs[0];

  useEffect(() => {
    const requested = searchParams.get('tab');
    const next = tabs.some((tab) => tab.id === requested) ? requested! : tabs[0]?.id || 'leads';
    if (next !== activeTab) setActiveTab(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tab availability changes only with the actor role
  }, [searchParams, user?.role]);

  useEffect(() => {
    if (activeTabData?.id) {
      setVisitedTabs((visited) => {
        if (visited.has(activeTabData.id)) return visited;
        return new Set(visited).add(activeTabData.id);
      });
    }
  }, [activeTabData?.id]);

  const changeTab = (tab: string) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <PageHeader title="Analytics" subtitle={activeTabData?.label} />
      <RecommendationStrip module="analytics" />

      <nav aria-label="Analytics reports" className="border-b border-border bg-card px-4 py-3 sm:px-6 lg:px-8">
        <div className="scrollbar-hide min-w-0 overflow-x-auto">
          <Tabs value={activeTab} onValueChange={(value) => value && changeTab(value)} className="w-fit">
            <TabsList className="w-max justify-start">
              {tabs.map((tab) => (
                <TabsTrigger key={tab.id} value={tab.id} className="flex-none gap-2 px-3">
                  <tab.icon className="h-4 w-4" aria-hidden="true" />
                  {tab.shortLabel}
                  <span className="sr-only">{tab.label}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </nav>

      <main id="analytics-panel" role="tabpanel" aria-label={activeTabData?.label} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        {tabs
          .filter((tab) => tab.id === activeTabData?.id || visitedTabs.has(tab.id))
          .map(({ id, component: Component }) => (
            <div key={id} hidden={id !== activeTabData?.id} aria-hidden={id !== activeTabData?.id}>
              <Component />
            </div>
          ))}
      </main>
    </div>
  );
};

export default Analytics;
