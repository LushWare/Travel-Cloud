export type DocType = 'quotation' | 'invoice' | 'receipt' | 'voucher';

export interface DocumentStatus {
  key: string;
  label: string;
}

const LABELS: Record<string, string> = {
  draft: 'Draft',
  not_sent: 'Not sent',
  sent: 'Sent',
  viewed: 'Viewed',
  accepted: 'Accepted',
  rejected: 'Rejected',
  expired: 'Expired',
  converted: 'Converted',
  paid: 'Paid',
  partial: 'Partially paid',
  overdue: 'Overdue',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

const RECEIPT_KIND: Record<string, string> = {
  paid_in_advance: 'Advance',
  paid_in_full: 'Paid in full',
  partial_payment: 'Partial payment',
  refunded: 'Refund',
};

const STATUS_CLASSES: Record<string, string> = {
  sent: 'bg-primary/10 text-primary',
  viewed: 'bg-primary/10 text-primary',
  accepted: 'bg-success/10 text-success',
  converted: 'bg-success/10 text-success',
  confirmed: 'bg-success/10 text-success',
  paid: 'bg-success/10 text-success',
  partial: 'bg-warning/10 text-warning',
  overdue: 'bg-warning/10 text-warning',
  expired: 'bg-warning/10 text-warning',
  rejected: 'bg-destructive/10 text-destructive',
  cancelled: 'bg-destructive/10 text-destructive',
  refunded: 'bg-destructive/10 text-destructive',
};

export const statusClass = (key: string) => STATUS_CLASSES[key] || 'bg-muted text-muted-foreground';

const norm =(value: unknown) => String(value || '').toLowerCase().replace(/-/g, '_');

export const wasSent = (doc: any) => Boolean(doc?.sentAt || doc?.emailSent || doc?.whatsappSent);

export const getDocumentStatus = (doc: any, type: DocType): DocumentStatus => {
  let key: string;
  if (type === 'receipt') {
    const receiptStatus = norm(doc?.receiptStatus);
    if (doc?.cancelledAt || receiptStatus === 'cancelled') key = 'cancelled';
    else if (receiptStatus === 'refunded') key = 'refunded';
    else key = wasSent(doc) ? 'sent' : 'not_sent';
  } else {
    const status = norm(doc?.status);
    key = !status || status === 'draft' ? (wasSent(doc) ? 'sent' : 'draft') : status;
  }
  return { key, label: LABELS[key] || key.replace(/_/g, ' ') };
};

export const getSentChannels = (doc: any): string[] => {
  const channels: string[] = [];
  if (doc?.emailSent) channels.push('Email');
  if (doc?.whatsappSent) channels.push('WhatsApp');
  return channels;
};

export const getSentDate = (doc: any): string | null =>
  doc?.sentAt || doc?.emailSentAt || doc?.whatsappSentAt || null;

export const getReceiptKind = (doc: any): string | null => RECEIPT_KIND[norm(doc?.receiptStatus)] || null;
