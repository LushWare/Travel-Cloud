import { describe, it, expect } from 'vitest';
import { getDocumentStatus, getSentChannels, getSentDate, getReceiptKind } from '../documentStatus';

describe('getDocumentStatus', () => {
  it('returns Sent for a receipt that was emailed', () => {
    const receipt = { receiptStatus: 'partial_payment', sentAt: '2026-11-20T10:00:00Z', emailSent: true };
    expect(getDocumentStatus(receipt, 'receipt')).toEqual({ key: 'sent', label: 'Sent' });
  });

  it('returns Not sent for a receipt that was never sent', () => {
    expect(getDocumentStatus({ receiptStatus: 'paid_in_full' }, 'receipt').label).toBe('Not sent');
  });

  it('returns Cancelled for a cancelled receipt even when it was sent', () => {
    const receipt = { receiptStatus: 'cancelled', emailSent: true };
    expect(getDocumentStatus(receipt, 'receipt').key).toBe('cancelled');
  });

  it('returns Sent for a draft voucher that was sent over WhatsApp', () => {
    const voucher = { status: 'draft', whatsappSent: true };
    expect(getDocumentStatus(voucher, 'voucher')).toEqual({ key: 'sent', label: 'Sent' });
  });

  it('returns Draft for a voucher that was never sent', () => {
    expect(getDocumentStatus({ status: 'draft' }, 'voucher').label).toBe('Draft');
  });

  it('keeps a later lifecycle status for a voucher', () => {
    expect(getDocumentStatus({ status: 'confirmed', emailSent: true }, 'voucher').label).toBe('Confirmed');
  });

  it('keeps Partially paid for an invoice', () => {
    expect(getDocumentStatus({ status: 'partial', sentAt: '2026-11-20T10:00:00Z' }, 'invoice').label).toBe('Partially paid');
  });
});

describe('getSentChannels', () => {
  it('lists both channels when sent by email and WhatsApp', () => {
    expect(getSentChannels({ emailSent: true, whatsappSent: true })).toEqual(['Email', 'WhatsApp']);
  });

  it('returns an empty list for an unsent document', () => {
    expect(getSentChannels({})).toEqual([]);
  });
});

describe('getSentDate', () => {
  it('falls back to the voucher email timestamp when sentAt is absent', () => {
    expect(getSentDate({ emailSentAt: '2026-11-21T09:00:00Z' })).toBe('2026-11-21T09:00:00Z');
  });
});

describe('getReceiptKind', () => {
  it('labels a partial payment receipt', () => {
    expect(getReceiptKind({ receiptStatus: 'partial_payment' })).toBe('Partial payment');
  });

  it('accepts the hyphenated database form', () => {
    expect(getReceiptKind({ receiptStatus: 'paid-in-full' })).toBe('Paid in full');
  });
});
