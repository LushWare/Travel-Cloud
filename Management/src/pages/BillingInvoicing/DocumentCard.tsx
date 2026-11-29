import { Eye, Download, Send, ExternalLink } from 'lucide-react';
import { formatCurrency } from '../../utils/currency.js';
import StatusBadge from './StatusBadge';
import type { DocumentType } from './types';

interface DocumentCardProps {
  documentType: DocumentType;
  typeLabel: string;
  documentNumber: string;
  status?: string;
  customerName?: string;
  customerEmail?: string;
  amount?: number;
  dateValue?: string;
  formatDate: (value?: string) => string;
  leadId?: string;
  onNavigateToLead: (leadId: string) => void;
  onView: () => void;
  onDownload: () => void;
  onSend?: () => void;
}

export default function DocumentCard({
  documentType,
  typeLabel,
  documentNumber,
  status,
  customerName,
  customerEmail,
  amount,
  dateValue,
  formatDate,
  leadId,
  onNavigateToLead,
  onView,
  onDownload,
  onSend,
}: DocumentCardProps) {
  return (
    <article className="group rounded-lg border border-border bg-card p-4 shadow-card transition-colors hover:border-primary/40">
      <button
        type="button"
        onClick={onView}
        aria-label={`View ${typeLabel.toLowerCase()} ${documentNumber}`}
        className="block w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div className="mb-3 flex items-start justify-between">
          <div>
            <p className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">{typeLabel}</p>
            <p className="flex items-center gap-1 font-mono text-sm font-semibold text-foreground group-hover:text-primary">
              {documentNumber}
            </p>
          </div>
          <StatusBadge documentType={documentType} status={status} />
        </div>

        <div className="mb-4 flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
            {(customerName || 'N').charAt(0).toUpperCase()}
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">{customerName || 'N/A'}</p>
            <p className="text-xs text-muted-foreground">{customerEmail || ''}</p>
          </div>
        </div>

        <div className="border-t border-border pt-3">
          {amount !== undefined && (
            <p className="font-mono text-lg font-bold tabular-nums text-foreground">{formatCurrency(amount)}</p>
          )}
          <p className="font-mono text-xs tabular-nums text-muted-foreground">{formatDate(dateValue)}</p>
        </div>
      </button>

      <div className="mt-2 flex justify-end gap-1 border-t border-border pt-2">
        {leadId && (
          <button
            type="button"
            onClick={() => onNavigateToLead(leadId)}
            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Open lead"
            aria-label="Open lead"
          >
            <ExternalLink className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onView}
          className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title="View Details"
          aria-label="View details"
        >
          <Eye className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onDownload}
          className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title="Download PDF"
          aria-label="Download PDF"
        >
          <Download className="h-4 w-4" />
        </button>
        {onSend && (
            <button
              type="button"
              onClick={onSend}
              className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Send Email"
              aria-label="Send email"
            >
              <Send className="h-4 w-4" />
            </button>
        )}
      </div>
    </article>
  );
}
