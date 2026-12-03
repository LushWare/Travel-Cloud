import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from '@/lib/toast';
import {
  Search,
  Download,
  Eye,
  Send,
  Receipt as ReceiptIcon,
  FileText,
  FileCheck,
  Ticket,
  History,
  Calendar,
  Filter,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Table as TableIcon,
  Loader2,
  FileDown,
  FileSpreadsheet,
} from 'lucide-react';
import { invoiceAPI, receiptAPI, quotationAPI, voucherAPI, paymentHistoryAPI } from '../../services/api.js';
import { formatCurrency } from '../../utils/currency.js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import StatusBadge from './StatusBadge';
import DocumentCard from './DocumentCard';
import DocumentDetailDialog from './DocumentDetailDialog';
import { getDocumentNumber, getDocumentAmount, getDocumentDate, matchesSearch, formatDate } from './helpers';
import type { BillingDocument, DocumentType, ViewMode, Quotation, Invoice, Receipt, Voucher, PaymentHistoryRecord } from './types';
import PageHeader from '@/components/PageHeader';
import LoadingState from '@/components/shared/LoadingState';
import RecommendationStrip from '@/features/recommendations/RecommendationStrip';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { buildBillingStatement, downloadBillingStatement, type StatementFormat } from './exportStatement';

// api.js is untyped legacy JS - every one of these clients shares the same
// ApiService.fetch() foundation (typed `Promise<any>` at the source, Phase
// 6.1), so a real interface here would just restate "unknown JSON".
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped service boundary, see above
const API_MAP: Record<DocumentType, any> = {
  quotation: quotationAPI,
  invoice: invoiceAPI,
  receipt: receiptAPI,
  voucher: voucherAPI,
  'payment-history': paymentHistoryAPI,
};

const TAB_META: { id: DocumentType; label: string; shortLabel: string; icon: typeof FileCheck }[] = [
  { id: 'quotation', label: 'Quotations', shortLabel: 'Quotes', icon: FileCheck },
  { id: 'invoice', label: 'Invoices', shortLabel: 'Invoices', icon: FileText },
  { id: 'receipt', label: 'Receipts', shortLabel: 'Receipts', icon: ReceiptIcon },
  { id: 'voucher', label: 'Vouchers', shortLabel: 'Vouchers', icon: Ticket },
  { id: 'payment-history', label: 'Payment History', shortLabel: 'History', icon: History },
];

const FETCH_ERROR_LABEL: Record<DocumentType, string> = {
  quotation: 'quotations',
  invoice: 'invoices',
  receipt: 'receipts',
  voucher: 'vouchers',
  'payment-history': 'payment history',
};

const DOWNLOAD_LABEL: Record<DocumentType, string> = {
  quotation: 'quotation',
  invoice: 'invoice',
  receipt: 'receipt',
  voucher: 'voucher',
  'payment-history': 'payment history',
};

const SEND_LABEL: Record<'quotation' | 'invoice' | 'receipt' | 'voucher', string> = {
  quotation: 'quotation',
  invoice: 'invoice',
  receipt: 'receipt',
  voucher: 'voucher',
};

const docActionClass = 'rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';
const BILLING_PAGE_SIZE = 12;
const DATE_FILTER_OPTIONS: Record<DocumentType, { value: string; label: string }[]> = {
  quotation: [
    { value: 'issueDate', label: 'Issue Date' },
    { value: 'validUntil', label: 'Valid Until' },
  ],
  invoice: [
    { value: 'issueDate', label: 'Issue Date' },
    { value: 'dueDate', label: 'Due Date' },
  ],
  receipt: [{ value: 'paymentDate', label: 'Payment Date' }],
  voucher: [
    { value: 'travelStartDate', label: 'Travel Start' },
    { value: 'travelEndDate', label: 'Travel End' },
  ],
  'payment-history': [{ value: 'paymentDate', label: 'Payment Date' }],
};

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
      <FileText className="mb-4 h-12 w-12 opacity-40" />
      <p>{message}</p>
    </div>
  );
}

function getNextDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

export default function BillingInvoicing() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTab, setActiveTab] = useState<DocumentType>(() => {
    const requested = searchParams.get('tab');
    return TAB_META.some((tab) => tab.id === requested) ? requested as DocumentType : 'quotation';
  });
  const [selected, setSelected] = useState<BillingDocument | null>(null);
  const idsParam = searchParams.get('ids');
  const recommendationFocus = searchParams.get('focus') === 'recommendation';
  const documentId = searchParams.get('documentId') || searchParams.get('invoiceId');

  const [documents, setDocuments] = useState<Record<DocumentType, BillingDocument[]>>({
    quotation: [],
    invoice: [],
    receipt: [],
    voucher: [],
    'payment-history': [],
  });
  const [loadedDocuments, setLoadedDocuments] = useState<Record<DocumentType, boolean>>({
    quotation: false,
    invoice: false,
    receipt: false,
    voucher: false,
    'payment-history': false,
  });
  const [documentCounts, setDocumentCounts] = useState<Record<DocumentType, number | null>>({
    quotation: null,
    invoice: null,
    receipt: null,
    voucher: null,
    'payment-history': null,
  });
  const inFlightRequests = useRef(new Set<string>());
  const [invoiceSummary, setInvoiceSummary] = useState<{ totalCollected: number; totalOutstanding: number } | null>(null);
  const [loading, setLoading] = useState<Record<DocumentType, boolean>>({
    quotation: false,
    invoice: false,
    receipt: false,
    voucher: false,
    'payment-history': false,
  });

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedDateField, setSelectedDateField] = useState('issueDate');
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const dateFilterOptions = DATE_FILTER_OPTIONS[activeTab];
  const dateField = dateFilterOptions.some((option) => option.value === selectedDateField)
    ? selectedDateField
    : dateFilterOptions[0].value;

  // Bumped when billing data changes elsewhere (or this page comes back on
  // screen); the load effects below re-read, served instantly from cache.
  const [liveTick, setLiveTick] = useState(0);
  useLiveRefresh(() => setLiveTick((tick) => tick + 1), ['/billing']);

  const changeTab = (tab: DocumentType) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchTerm, startDate, endDate, dateField, idsParam]);

  useEffect(() => {
    let cancelled = false;
    const fetchInvoiceSummary = async () => {
      try {
        const response = await invoiceAPI.getStats();
        if (!(response.success || response.status === 'success') || cancelled) return;
        setInvoiceSummary({
          totalCollected: Number(response.data?.totalCollected) || 0,
          totalOutstanding: Number(response.data?.totalOutstanding) || 0,
        });
      } catch (error) {
        console.error('Error fetching invoice stats:', error);
      }
    };
    void fetchInvoiceSummary();
    return () => {
      cancelled = true;
    };
  }, [liveTick]);

  const fetchDocuments = async (type: DocumentType) => {
    const requestKey = [type, startDate, endDate, dateField, type === activeTab ? idsParam || '' : ''].join(':');
    if (inFlightRequests.current.has(requestKey)) return;
    inFlightRequests.current.add(requestKey);

    try {
      if (!loadedDocuments[type]) {
        setLoading((prev) => ({ ...prev, [type]: true }));
      }
      const params: Record<string, string | number> = { limit: 100, page: 1 };
      if (startDate || endDate) {
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;
        params.dateField = dateField;
      }
      if (idsParam && type === activeTab) params.ids = idsParam;
      const response = await API_MAP[type].getAll(params);
      if (response.success || response.status === 'success') {
        const allDocuments = Array.isArray(response.data) ? [...response.data] : [];
        const total = Number.isFinite(Number(response.total)) ? Number(response.total) : allDocuments.length;
        for (let page = 2; allDocuments.length < total; page += 1) {
          const nextResponse = await API_MAP[type].getAll({ ...params, page });
          if (!(nextResponse.success || nextResponse.status === 'success')) {
            throw new Error(`Failed to fetch page ${page} of ${FETCH_ERROR_LABEL[type]}`);
          }
          const nextPage = Array.isArray(nextResponse.data) ? nextResponse.data : [];
          if (nextPage.length === 0) break;
          allDocuments.push(...nextPage);
        }
        setDocuments((prev) => ({ ...prev, [type]: allDocuments }));
        setLoadedDocuments((prev) => ({ ...prev, [type]: true }));
        if (!idsParam) setDocumentCounts((prev) => ({ ...prev, [type]: total }));
      } else {
        toast.error(`Failed to fetch ${FETCH_ERROR_LABEL[type]}`);
      }
    } catch (error) {
      console.error(`Error fetching ${type}:`, error);
      toast.error(`Failed to fetch ${FETCH_ERROR_LABEL[type]}`);
    } finally {
      inFlightRequests.current.delete(requestKey);
      setLoading((prev) => ({ ...prev, [type]: false }));
    }
  };

  useEffect(() => {
    fetchDocuments(activeTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch only the active tab on date/tab/id change
  }, [startDate, endDate, dateField, activeTab, idsParam, liveTick]);

  useEffect(() => {
    let cancelled = false;
    const fetchOtherTabCounts = async () => {
      const results = await Promise.all(
        TAB_META.filter((tab) => tab.id !== activeTab).map(async (tab) => {
          const params: Record<string, string | number> = { limit: 1, page: 1 };
          if (startDate || endDate) {
            if (startDate) params.startDate = startDate;
            if (endDate) params.endDate = endDate;
            params.dateField = DATE_FILTER_OPTIONS[tab.id].some((option) => option.value === selectedDateField)
              ? selectedDateField
              : DATE_FILTER_OPTIONS[tab.id][0].value;
          }
          try {
            const response = await API_MAP[tab.id].getAll(params);
            if (!(response.success || response.status === 'success')) return null;
            const count = Number.isFinite(Number(response.total))
              ? Number(response.total)
              : Array.isArray(response.data) ? response.data.length : 0;
            return [tab.id, count] as const;
          } catch (error) {
            console.error(`Error fetching ${FETCH_ERROR_LABEL[tab.id]} count:`, error);
            return null;
          }
        })
      );
      if (cancelled) return;
      setDocumentCounts((prev) => ({
        ...prev,
        ...Object.fromEntries(results.filter((result) => result !== null)),
      }));
    };
    void fetchOtherTabCounts();
    return () => {
      cancelled = true;
    };
  }, [activeTab, startDate, endDate, selectedDateField, liveTick]);

  useEffect(() => {
    if (!idsParam || !recommendationFocus || loading[activeTab]) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('recommendation-target')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [idsParam, recommendationFocus, activeTab, loading]);

  useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested && TAB_META.some((tab) => tab.id === requested) && requested !== activeTab) {
      setActiveTab(requested as DocumentType);
    }
  }, [activeTab, searchParams]);

  useEffect(() => {
    if (!documentId) return;
    const requested = documents[activeTab].find((document) => document.id === documentId);
    if (requested) setSelected(requested);
  }, [activeTab, documentId, documents]);

  const handleNavigateToLead = useCallback((leadId: string) => {
    if (!leadId) {
      toast.error('Lead ID not found');
      return;
    }
    const params = new URLSearchParams({ ids: leadId, leadId, open: '1' });
    navigate(`/leads?${params.toString()}`);
  }, [navigate]);

  const handleDownload = async (type: DocumentType, id: string) => {
    try {
      await API_MAP[type].downloadPDF(id);
      toast.success(`${DOWNLOAD_LABEL[type].charAt(0).toUpperCase()}${DOWNLOAD_LABEL[type].slice(1)} PDF downloaded`);
    } catch (error) {
      console.error(`Error downloading ${type} PDF:`, error);
      toast.error(`Failed to download ${DOWNLOAD_LABEL[type]} PDF`);
    }
  };

  const handleSend = async (type: 'quotation' | 'invoice' | 'receipt' | 'voucher', id: string) => {
    try {
      if (type === 'voucher') await voucherAPI.sendEmail(id);
      else await API_MAP[type].send(id);
      toast.success(`${SEND_LABEL[type].charAt(0).toUpperCase()}${SEND_LABEL[type].slice(1)} sent successfully`);
    } catch (error) {
      console.error(`Error sending ${type}:`, error);
      toast.error(`Failed to send ${SEND_LABEL[type]}`);
    }
  };

  const handleClearDateFilter = () => {
    setStartDate('');
    setEndDate('');
  };

  const handleStartDateChange = (nextStartDate: string) => {
    setStartDate(nextStartDate);
    if (nextStartDate) {
      const minimumEndDate = getNextDate(nextStartDate);
      if (!endDate || endDate < minimumEndDate) setEndDate(minimumEndDate);
    }
  };

  const filtered = useMemo(
    () => documents[activeTab].filter((item) => matchesSearch(activeTab, item, searchTerm)),
    [documents, activeTab, searchTerm]
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / BILLING_PAGE_SIZE));
  const pageStart = (currentPage - 1) * BILLING_PAGE_SIZE;
  const pageDocuments = filtered.slice(pageStart, pageStart + BILLING_PAGE_SIZE);

  const currentTab = TAB_META.find((t) => t.id === activeTab)!;
  const currentDateFieldLabel = dateFilterOptions.find((option) => option.value === dateField)?.label || 'Date';

  const handleExportStatement = async (format: StatementFormat) => {
    setExportOpen(false);
    setExporting(true);
    try {
      const statement = buildBillingStatement({
        type: activeTab,
        tabLabel: currentTab.label,
        documents: filtered,
        dateFieldLabel: currentDateFieldLabel,
        startDate,
        endDate,
      });
      await downloadBillingStatement(statement, format);
      toast.success(`${format === 'xlsx' ? 'Excel' : format.toUpperCase()} statement downloaded`);
    } catch (error) {
      console.error(`Error exporting ${activeTab} statement:`, error);
      toast.error(`Failed to export ${currentTab.label.toLowerCase()} statement`);
    } finally {
      setExporting(false);
    }
  };

  const totalRevenue = invoiceSummary?.totalCollected ?? (documents.invoice as Invoice[]).reduce((sum, inv) => sum + (inv.paidAmount || 0), 0);
  const totalOutstanding = invoiceSummary?.totalOutstanding ?? (documents.invoice as Invoice[]).reduce((sum, inv) => sum + (inv.outstandingAmount || 0), 0);

  const columns = useMemo<DataTableColumn<BillingDocument>[]>(() => {
    const actionsColumn: DataTableColumn<BillingDocument> = {
      key: 'actions',
      header: 'Actions',
      className: 'text-right',
      render: (item) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button type="button" className={docActionClass} title="View Details" onClick={() => setSelected(item)}>
            <Eye className="h-4 w-4" />
          </button>
          {item.leadId && (
            <button type="button" className={docActionClass} title="Open lead" aria-label="Open lead" onClick={() => handleNavigateToLead(item.leadId!)}>
              <ExternalLink className="h-4 w-4" />
            </button>
          )}
          <button type="button" className={docActionClass} title="Download PDF" onClick={() => handleDownload(activeTab, item.id)}>
            <Download className="h-4 w-4" />
          </button>
          {activeTab !== 'payment-history' && (
            <button
              type="button"
              className={docActionClass}
              title="Send Email"
              onClick={() => handleSend(activeTab as 'quotation' | 'invoice' | 'receipt' | 'voucher', item.id)}
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    };

    const customerColumn: DataTableColumn<BillingDocument> = {
      key: 'customer',
      header: 'Customer',
      render: (item) => (
        <div>
          <p className="font-medium text-foreground">{item.customerName || 'N/A'}</p>
          <p className="text-xs text-muted-foreground">{item.customerEmail || ''}</p>
        </div>
      ),
    };

    switch (activeTab) {
      case 'quotation':
        return [
          { key: 'quotationNumber', header: 'Number', className: 'font-mono font-medium text-foreground', render: (item) => (item as Quotation).quotationNumber },
          customerColumn,
          { key: 'issueDate', header: 'Issue Date', numeric: true, render: (item) => formatDate((item as Quotation).issueDate || item.createdAt) },
          { key: 'validUntil', header: 'Valid Until', numeric: true, render: (item) => formatDate((item as Quotation).validUntil) },
          { key: 'totalAmount', header: 'Amount', numeric: true, render: (item) => formatCurrency((item as Quotation).totalAmount) },
          { key: 'status', header: 'Status', render: (item) => <StatusBadge documentType="quotation" status={(item as Quotation).status} /> },
          actionsColumn,
        ];
      case 'invoice':
        return [
          { key: 'invoiceNumber', header: 'Number', className: 'font-mono font-medium text-foreground', render: (item) => (item as Invoice).invoiceNumber },
          customerColumn,
          { key: 'issueDate', header: 'Issue Date', numeric: true, render: (item) => formatDate((item as Invoice).issueDate || item.createdAt) },
          { key: 'dueDate', header: 'Due Date', numeric: true, render: (item) => formatDate((item as Invoice).dueDate) },
          { key: 'totalAmount', header: 'Total', numeric: true, render: (item) => formatCurrency((item as Invoice).totalAmount) },
          { key: 'paidAmount', header: 'Paid', numeric: true, className: 'text-success', render: (item) => formatCurrency((item as Invoice).paidAmount) },
          { key: 'outstandingAmount', header: 'Due', numeric: true, className: 'text-warning', render: (item) => formatCurrency((item as Invoice).outstandingAmount) },
          { key: 'status', header: 'Status', render: (item) => <StatusBadge documentType="invoice" status={(item as Invoice).status} /> },
          actionsColumn,
        ];
      case 'receipt':
        return [
          { key: 'receiptNumber', header: 'Number', className: 'font-mono font-medium text-foreground', render: (item) => (item as Receipt).receiptNumber },
          customerColumn,
          { key: 'paymentDate', header: 'Date', numeric: true, render: (item) => formatDate((item as Receipt).paymentDate) },
          { key: 'paymentMethod', header: 'Method', className: 'capitalize', render: (item) => (item as Receipt).paymentMethod || 'N/A' },
          { key: 'amount', header: 'Amount', numeric: true, render: (item) => formatCurrency((item as Receipt).amount) },
          { key: 'status', header: 'Status', render: (item) => <StatusBadge documentType="receipt" status={(item as Receipt).receiptStatus} /> },
          actionsColumn,
        ];
      case 'voucher':
        return [
          { key: 'voucherNumber', header: 'Number', className: 'font-mono font-medium text-foreground', render: (item) => (item as Voucher).voucherNumber },
          customerColumn,
          { key: 'package', header: 'Package', render: (item) => (item as Voucher).packageDetails?.name || 'N/A' },
          {
            key: 'travelDates',
            header: 'Travel Date',
            render: (item) => `${formatDate((item as Voucher).travelStartDate)} - ${formatDate((item as Voucher).travelEndDate)}`,
          },
          { key: 'status', header: 'Status', render: (item) => <StatusBadge documentType="voucher" status={(item as Voucher).status} /> },
          actionsColumn,
        ];
      case 'payment-history':
        return [
          { key: 'paymentHistoryNumber', header: 'Number', className: 'font-mono font-medium text-foreground', render: (item) => (item as PaymentHistoryRecord).paymentHistoryNumber },
          customerColumn,
          {
            key: 'refs',
            header: 'Receipt / Invoice',
            render: (item) => (
              <div className="flex flex-col font-mono text-xs tabular-nums text-muted-foreground">
                <span>R: {(item as PaymentHistoryRecord).receiptId ? (item as PaymentHistoryRecord).receiptId!.slice(0, 8) : '-'}</span>
                <span>I: {(item as PaymentHistoryRecord).invoiceId ? (item as PaymentHistoryRecord).invoiceId!.slice(0, 8) : '-'}</span>
              </div>
            ),
          },
          { key: 'paymentMethod', header: 'Method', className: 'capitalize', render: (item) => (item as PaymentHistoryRecord).paymentMethod || 'N/A' },
          { key: 'paymentDate', header: 'Date', numeric: true, render: (item) => formatDate((item as PaymentHistoryRecord).paymentDate) },
          { key: 'amount', header: 'Amount', numeric: true, className: 'text-success', render: (item) => formatCurrency((item as PaymentHistoryRecord).amount) },
          { key: 'status', header: 'Status', render: (item) => <StatusBadge documentType="payment-history" status={(item as PaymentHistoryRecord).status} /> },
          actionsColumn,
        ];
    }
  }, [activeTab, handleNavigateToLead]);

  return (
      <div className="min-h-screen bg-background">
      <PageHeader
        title="Billing"
        subtitle="Finance management"
      />
      <RecommendationStrip module="billing" />
      <main className="min-w-0">
        <div className="border-b border-border bg-card px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <nav aria-label="Billing documents" className="scrollbar-hide min-w-0 overflow-x-auto">
              <Tabs value={activeTab} onValueChange={(value) => value && changeTab(value as DocumentType)}>
                <TabsList className="w-max min-w-full justify-start">
                  {TAB_META.map((tab) => (
                    <TabsTrigger key={tab.id} value={tab.id} className="flex-none gap-2 px-3">
                      <tab.icon className="h-4 w-4" />
                      {tab.shortLabel}
                      <span className="rounded-full bg-background/20 px-1.5 py-0.5 text-xs tabular-nums">
                        {documentCounts[tab.id] ?? (loadedDocuments[tab.id] ? documents[tab.id].length : '—')}
                      </span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </nav>

            <dl className="grid grid-cols-2 gap-2 lg:w-auto lg:shrink-0">
              <div className="flex min-w-0 items-center justify-between gap-3 rounded-md border border-success/20 bg-success/10 px-3 py-2">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-success/70 sm:text-xs">Revenue</dt>
                <dd className="shrink-0 whitespace-nowrap font-mono text-sm font-bold tabular-nums text-success">{formatCurrency(totalRevenue)}</dd>
              </div>
              <div className="flex min-w-0 items-center justify-between gap-3 rounded-md border border-warning/20 bg-warning/10 px-3 py-2">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-warning/70 sm:text-xs">Outstanding</dt>
                <dd className="shrink-0 whitespace-nowrap font-mono text-sm font-bold tabular-nums text-warning">{formatCurrency(totalOutstanding)}</dd>
              </div>
            </dl>
          </div>

          {idsParam && (
            <div className="mt-3 flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2">
              <p className="text-sm text-foreground">
                Active filter: linked {currentTab.label.toLowerCase()} <span className="font-mono tabular-nums">({documents[activeTab].length})</span>
              </p>
              <Button variant="ghost" size="xs" onClick={() => setSearchParams({ tab: activeTab })}>
                Clear filter
              </Button>
            </div>
          )}
          <div className="mt-3 flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder={`Search ${currentTab.label.toLowerCase()}...`}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>

              <Button
                type="button"
                variant={showDateFilter || startDate || endDate ? 'default' : 'outline'}
                size="sm"
                className="gap-2"
                onClick={() => setShowDateFilter(!showDateFilter)}
                aria-expanded={showDateFilter}
                aria-controls="billing-date-filters"
              >
                <Filter className="h-4 w-4" />
                Date filters
              </Button>

              <Popover open={exportOpen} onOpenChange={setExportOpen}>
                <PopoverTrigger
                  aria-label="Export statement"
                  title="Export statement"
                  disabled={exporting || loading[activeTab] || filtered.length === 0}
                  className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-[0.8rem] font-medium text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
                >
                  {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Export
                </PopoverTrigger>
                <PopoverContent className="w-48 p-1" align="end">
                  <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">Download statement</p>
                  <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => void handleExportStatement('csv')}>
                    <FileText className="h-4 w-4 text-muted-foreground" /> CSV
                  </button>
                  <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => void handleExportStatement('xlsx')}>
                    <FileSpreadsheet className="h-4 w-4 text-muted-foreground" /> Excel (.xlsx)
                  </button>
                  <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => void handleExportStatement('pdf')}>
                    <FileDown className="h-4 w-4 text-muted-foreground" /> PDF
                  </button>
                </PopoverContent>
              </Popover>

              <div role="group" aria-label="View mode" className="flex shrink-0 items-center gap-0.5">
                <Button
                  type="button"
                  variant={viewMode === 'table' ? 'secondary' : 'ghost'}
                  size="icon-sm"
                  onClick={() => setViewMode('table')}
                  title="Table View"
                  aria-label="Table view"
                >
                  <TableIcon className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                  size="icon-sm"
                  onClick={() => setViewMode('grid')}
                  title="Grid View"
                  aria-label="Grid view"
                >
                  <LayoutGrid className="h-4 w-4" />
                </Button>
              </div>
          </div>

          {showDateFilter && (
              <div id="billing-date-filters" className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-muted/50 p-3 sm:mt-4 sm:p-4">
                <span className="hidden h-8 w-5 shrink-0 items-center justify-center self-end sm:flex">
                  <Calendar className="h-5 w-5 text-muted-foreground" />
                </span>
                <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-medium text-foreground sm:flex-none">
                  <span>Date field</span>
                  <select
                    aria-label="Date field"
                    value={dateField}
                    onChange={(event) => setSelectedDateField(event.target.value)}
                    className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm font-normal"
                  >
                    {dateFilterOptions.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-36 flex-1 flex-col gap-1 text-xs font-medium text-foreground sm:flex-none">
                  <span>From date</span>
                  <Input aria-label="From date" type="date" value={startDate} onChange={(e) => handleStartDateChange(e.target.value)} />
                </label>
                <label className="flex min-w-36 flex-1 flex-col gap-1 text-xs font-medium text-foreground sm:flex-none">
                  <span>Through date</span>
                  <Input aria-label="Through date" type="date" value={endDate} min={startDate ? getNextDate(startDate) : undefined} onChange={(e) => setEndDate(e.target.value)} />
                </label>
                {(startDate || endDate) && (
                  <Button type="button" variant="ghost" size="sm" onClick={handleClearDateFilter}>
                    Clear
                  </Button>
                )}
              </div>
          )}
        </div>

          <div id="recommendation-target" className="scroll-mt-20 p-4 sm:p-5 lg:p-6">
            {loading[activeTab] ? (
              <LoadingState message={`Loading ${FETCH_ERROR_LABEL[activeTab]}...`} />
            ) : filtered.length === 0 ? (
              <EmptyState message={`No ${currentTab.label.toLowerCase()} found`} />
            ) : (
              <>
                {viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3 2xl:grid-cols-4">
                    {pageDocuments.map((item) => (
                      <DocumentCard
                        key={item.id}
                        documentType={activeTab}
                        typeLabel={currentTab.label.replace(/s$/, '')}
                        documentNumber={getDocumentNumber(activeTab, item)}
                        status={(item as Receipt).receiptStatus ?? (item as { status?: string }).status}
                        customerName={item.customerName}
                        customerEmail={item.customerEmail}
                        amount={getDocumentAmount(activeTab, item)}
                        dateValue={getDocumentDate(activeTab, item)}
                        formatDate={formatDate}
                        leadId={item.leadId}
                        onNavigateToLead={handleNavigateToLead}
                        onView={() => setSelected(item)}
                        onDownload={() => handleDownload(activeTab, item.id)}
                        onSend={activeTab === 'payment-history' ? undefined : () => handleSend(activeTab as 'quotation' | 'invoice' | 'receipt' | 'voucher', item.id)}
                      />
                    ))}
                  </div>
                ) : (
                  <DataTable columns={columns} data={pageDocuments} getRowKey={(item) => item.id} onRowClick={setSelected} />
                )}

                <div className="mt-4 flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted-foreground">
                    Showing {pageStart + 1}-{Math.min(pageStart + BILLING_PAGE_SIZE, filtered.length)} of {filtered.length}
                  </p>
                  <nav aria-label="Document pagination" className="flex items-center justify-between gap-2 sm:justify-end">
                    <Button type="button" variant="outline" size="sm" disabled={currentPage === 1} onClick={() => setCurrentPage((page) => page - 1)}>
                      <ChevronLeft className="h-4 w-4" /> Previous
                    </Button>
                    <span className="min-w-20 text-center text-sm tabular-nums text-muted-foreground" aria-live="polite">
                      Page {currentPage} of {totalPages}
                    </span>
                    <Button type="button" variant="outline" size="sm" disabled={currentPage >= totalPages} onClick={() => setCurrentPage((page) => page + 1)}>
                      Next <ChevronRight className="h-4 w-4" />
                    </Button>
                  </nav>
                </div>
              </>
            )}
          </div>
      </main>

      <DocumentDetailDialog
        documentType={activeTab}
        open={selected !== null}
        onClose={() => setSelected(null)}
        data={selected}
        formatDate={formatDate}
        onDownload={() => selected && handleDownload(activeTab, selected.id)}
        onOpenLead={selected?.leadId ? () => handleNavigateToLead(selected.leadId!) : undefined}
        onSend={
          selected && activeTab !== 'payment-history'
            ? () => handleSend(activeTab as 'quotation' | 'invoice' | 'receipt' | 'voucher', selected.id)
            : undefined
        }
      />
      </div>
  );
}
