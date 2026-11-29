import { useRef, useState } from 'react';
import {
  Users, UserCheck, UserX, TrendingUp, ChevronRight,
  Search, Loader2, Minus, Plus,
} from 'lucide-react';
import { leadAPI } from '../../../services/api';
import toast from '@/lib/toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatPercent } from '@/utils/number';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import type { LucideIcon } from 'lucide-react';
import { StatCard } from '@/components/shared/StatCard';
import { repLabelFor } from '../utils/salesRepLabel';

interface StatSummary {
  total: number;
  assigned: number;
  unassigned: number;
  converted: number;
  conversionRate: string | number;
}

interface SalesRep {
  id: string;
  name: string;
}

interface LeadStatsProps {
  summary?: StatSummary;
  salesReps: SalesRep[];
  onAssignSuccess?: () => void;
}

type StatKey = 'total' | 'assigned' | 'unassigned' | 'conversion';

const LeadStats = ({ summary, salesReps, onAssignSuccess }: LeadStatsProps) => {
  const [showModal, setShowModal] = useState(false);
  const [modalType, setModalType] = useState<StatKey | null>(null);
  const [modalLeads, setModalLeads] = useState<any[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [leadLoadError, setLeadLoadError] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRep, setSelectedRep] = useState('');
  const [bulkAssignCount, setBulkAssignCount] = useState('1');
  const [assigningLeads, setAssigningLeads] = useState<Record<string, boolean>>({});
  const [bulkAssigning, setBulkAssigning] = useState(false);
  const [bulkAssignProgress, setBulkAssignProgress] = useState(0);
  const [bulkAssignTotal, setBulkAssignTotal] = useState(0);
  const loadRequestId = useRef(0);

  // Fallback if summary is not yet loaded
  const stats = summary || { total: 0, assigned: 0, unassigned: 0, converted: 0, conversionRate: '0.0' };

  const handleStatClick = (type: StatKey) => {
    const requestId = ++loadRequestId.current;
    setModalType(type);
    setModalLeads([]);
    setLoadingLeads(true);
    setLeadLoadError(false);
    setShowModal(true);
    setSearchTerm('');
    setSelectedRep('');
    setBulkAssignCount('1');

    void (async () => {
      try {
        const pageSize = 100;
        const firstResponse = await leadAPI.getAllLeads({ page: 1, limit: pageSize } as any);
        const apiLeads: any[] = Array.isArray(firstResponse.data)
          ? firstResponse.data
          : firstResponse.data?.leads || [];
        const pageCount = Number(firstResponse.pagination?.pages) || 1;

        for (let page = 2; page <= pageCount; page += 1) {
          const response = await leadAPI.getAllLeads({ page, limit: pageSize } as any);
          const pageLeads = Array.isArray(response.data) ? response.data : response.data?.leads || [];
          apiLeads.push(...pageLeads);
        }

        let filtered: any[];
        // 'converted' was dead code here in the original: handleStatClick's
        // `type` param only ever receives 'total'/'assigned'/'unassigned' (the
        // 'conversion' stat tile is non-clickable), so this branch could never
        // fire - confirmed by TS's real type-checking, not guessed.
        if (type === 'total') filtered = apiLeads;
        else if (type === 'assigned') filtered = apiLeads.filter((lead: any) => Boolean(lead.assignedToId));
        else if (type === 'unassigned') filtered = apiLeads.filter((lead: any) => !lead.assignedToId);
        else filtered = [];

        if (requestId === loadRequestId.current) setModalLeads(filtered);
      } catch (e) {
        if (requestId === loadRequestId.current) {
          setLeadLoadError(true);
          toast.error('Failed to load leads list');
        }
      } finally {
        if (requestId === loadRequestId.current) setLoadingLeads(false);
      }
    })();
  };

  const handleAssign = async (leadId: string, repId: string) => {
    if (!repId) return;
    setAssigningLeads((prev) => ({ ...prev, [leadId]: true }));
    try {
      await leadAPI.assignLead(leadId, repId);
      toast.success('Lead assigned successfully');
      onAssignSuccess?.();
      setModalLeads((prev) => prev.filter((l) => (l._id || l.id) !== leadId));
    } catch (err) {
      toast.error('Failed to assign lead');
    } finally {
      setAssigningLeads((prev) => ({ ...prev, [leadId]: false }));
    }
  };

  const handleBulkAssign = async () => {
    const requestedCount = Number(bulkAssignCount);
    if (
      !selectedRep ||
      !Number.isInteger(requestedCount) ||
      requestedCount < 1 ||
      requestedCount > filteredModalLeads.length ||
      bulkAssigning ||
      Object.values(assigningLeads).some(Boolean)
    ) return;

    const leadIds = filteredModalLeads
      .slice(0, requestedCount)
      .map((lead) => String(lead._id || lead.id));
    if (leadIds.length === 0) return;

    setBulkAssigning(true);
    setBulkAssignProgress(0);
    setBulkAssignTotal(leadIds.length);
    const failedIds: string[] = [];
    const assignedIds: string[] = [];
    let completed = 0;

    try {
      for (let index = 0; index < leadIds.length; index += 5) {
        const batch = leadIds.slice(index, index + 5);
        const results = await Promise.allSettled(
          batch.map((leadId) => leadAPI.assignLead(leadId, selectedRep))
        );
        const batchAssigned: string[] = [];

        results.forEach((result, resultIndex) => {
          if (result.status === 'fulfilled') {
            batchAssigned.push(batch[resultIndex]);
            assignedIds.push(batch[resultIndex]);
          } else {
            failedIds.push(batch[resultIndex]);
          }
        });

        completed += batch.length;
        setBulkAssignProgress(completed);
        setModalLeads((prev) => prev.filter((lead) => !batchAssigned.includes(String(lead._id || lead.id))));
      }

      if (assignedIds.length > 0) {
        toast.success(`${assignedIds.length} lead${assignedIds.length === 1 ? '' : 's'} assigned successfully`);
        onAssignSuccess?.();
      }
      if (failedIds.length > 0) {
        toast.error(`Could not assign ${failedIds.length} lead${failedIds.length === 1 ? '' : 's'}. Failed leads remain selected.`);
      }
    } finally {
      setBulkAssigning(false);
      setBulkAssignProgress(0);
      setBulkAssignTotal(0);
    }
  };

  const filteredModalLeads = modalLeads.filter((lead) => {
    const search = searchTerm.toLowerCase();
    return (
      (lead.name || '').toLowerCase().includes(search) ||
      (lead.email || '').toLowerCase().includes(search) ||
      (lead.phone || '').includes(search)
    );
  });
  const requestedBulkCount = Number(bulkAssignCount);
  const canBulkAssign = Number.isInteger(requestedBulkCount)
    && requestedBulkCount > 0
    && requestedBulkCount <= filteredModalLeads.length;

  const statCards: { key: StatKey; label: string; value: string | number; icon: LucideIcon; color: 'muted' | 'success' | 'warning' | 'primary'; clickable?: boolean }[] = [
    { key: 'total', label: 'Total Leads', value: stats.total, icon: Users, color: 'muted' },
    { key: 'assigned', label: 'Assigned', value: stats.assigned, icon: UserCheck, color: 'success' },
    { key: 'unassigned', label: 'Unassigned', value: stats.unassigned, icon: UserX, color: 'warning' },
    { key: 'conversion', label: 'Conversion Rate', value: formatPercent(stats.conversionRate), icon: TrendingUp, color: 'primary', clickable: false },
  ];

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          const isClickable = stat.clickable !== false && stat.key !== 'conversion';

          return (
            <div
              key={stat.key}
              role={isClickable ? 'button' : undefined}
              tabIndex={isClickable ? 0 : undefined}
              aria-label={isClickable ? `Show ${stat.label.toLowerCase()} list` : undefined}
              onClick={() => isClickable && handleStatClick(stat.key)}
              onKeyDown={(event) => {
                if (!isClickable || (event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                void handleStatClick(stat.key);
              }}
              className={isClickable ? 'h-full cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2' : 'h-full'}
            >
              <StatCard
                icon={Icon}
                label={stat.label}
                value={stat.value}
                color={stat.color}
                trailingIcon={isClickable ? ChevronRight : undefined}
                className={`h-full ${isClickable ? 'cursor-pointer transition-shadow hover:shadow-[var(--shadow-card)]' : ''}`}
              />
            </div>
          );
        })}
      </div>

      {/* Modal */}
      <Dialog
        open={showModal}
        onOpenChange={(open) => {
          setShowModal(open);
          if (!open) loadRequestId.current += 1;
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="capitalize">{modalType} Leads</DialogTitle>
            <DialogDescription>
              {loadingLeads ? 'Loading leads...' : leadLoadError ? 'Unable to load leads' : `${filteredModalLeads.length} leads`}
            </DialogDescription>
          </DialogHeader>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search leads..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>

          {modalType === 'unassigned' && !loadingLeads && !leadLoadError && filteredModalLeads.length > 0 && (
            <div className="flex flex-col gap-3 border-b border-border py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="bulk-assignment-count" className="text-sm font-medium text-foreground">
                  Assign first
                </label>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Decrease number of leads"
                    disabled={bulkAssigning || !Number.isInteger(requestedBulkCount) || requestedBulkCount <= 1}
                    onClick={() => setBulkAssignCount(String(requestedBulkCount - 1))}
                  >
                    <Minus />
                  </Button>
                  <Input
                    id="bulk-assignment-count"
                    aria-label="Number of leads"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max={filteredModalLeads.length}
                    value={bulkAssignCount}
                    onChange={(event) => setBulkAssignCount(event.target.value)}
                    disabled={bulkAssigning}
                    className="h-8 w-16 px-2 text-center"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Increase number of leads"
                    disabled={bulkAssigning || !Number.isInteger(requestedBulkCount) || requestedBulkCount >= filteredModalLeads.length}
                    onClick={() => setBulkAssignCount(String(requestedBulkCount + 1))}
                  >
                    <Plus />
                  </Button>
                </div>
                <span className="text-sm text-muted-foreground">of {filteredModalLeads.length}</span>
              </div>
              <div className="flex items-center gap-2">
                <Select value={selectedRep} onValueChange={(value) => setSelectedRep(String(value))}>
                  <SelectTrigger className="w-40" aria-label="Select sales rep">
                    <SelectValue placeholder="Select Rep">
                      {(value: string) => salesReps.find((rep) => rep.id === value)?.name ?? value}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {salesReps.map((rep) => (
                      <SelectItem key={rep.id} value={rep.id}>{rep.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  onClick={handleBulkAssign}
                  disabled={!selectedRep || !canBulkAssign || bulkAssigning || Object.values(assigningLeads).some(Boolean)}
                >
                  {bulkAssigning ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                  {bulkAssigning
                    ? `Assigning ${bulkAssignProgress}/${bulkAssignTotal}...`
                    : `Assign first ${canBulkAssign ? requestedBulkCount : 0}`}
                </Button>
              </div>
            </div>
          )}

          {/* Content */}
          <div className="overflow-y-auto flex-1 -mx-6 px-6">
            {loadingLeads ? (
              <div role="status" className="py-12 flex flex-col items-center gap-3 text-muted-foreground">
                <Loader2 className="w-6 h-6 animate-spin" />
                <p>Loading leads...</p>
              </div>
            ) : leadLoadError ? (
              <div className="py-12 flex flex-col items-center gap-3 text-center">
                <p className="text-muted-foreground">Couldn&apos;t load the leads. Please try again.</p>
                {modalType && (
                  <Button variant="outline" size="sm" onClick={() => handleStatClick(modalType)}>
                    Retry
                  </Button>
                )}
              </div>
            ) : filteredModalLeads.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                <Users className="w-10 h-10 mx-auto mb-3 text-muted-foreground/50" />
                <p>No leads found</p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {filteredModalLeads.map((lead, index) => {
                  const leadId = lead._id || lead.id;
                  const isAssigning = assigningLeads[leadId];

                  return (
                    <div key={leadId} className="py-4 hover:bg-muted/50">
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-4">
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-foreground truncate">{lead.name}</p>
                            <p className="text-sm text-muted-foreground truncate">
                              {lead.phone} • {lead.destination || 'No destination'}
                            </p>
                          </div>
                        </div>

                        {modalType === 'unassigned' && (
                          <div className="flex items-center gap-2 shrink-0">
                            <Button
                              size="sm"
                              onClick={() => handleAssign(leadId, selectedRep)}
                              disabled={
                                !selectedRep ||
                                !canBulkAssign ||
                                index >= requestedBulkCount ||
                                isAssigning ||
                                bulkAssigning
                              }
                            >
                              {isAssigning ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Assign'}
                            </Button>
                          </div>
                        )}

                        {modalType !== 'unassigned' && (
                          <span className="text-sm text-muted-foreground">
                            {repLabelFor(lead.assignedToId, salesReps)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default LeadStats;
