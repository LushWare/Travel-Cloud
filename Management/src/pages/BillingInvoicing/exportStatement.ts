import type { BillingDocument, DocumentType, Invoice, PaymentHistoryRecord, Quotation, Receipt, Voucher } from './types';
import { getDocumentNumber, getDocumentStatus, formatDate } from './helpers';
import { CURRENCY_CODE } from '../../utils/currency.js';

type StatementValue = string | number;

interface StatementColumn {
  label: string;
  value: (document: BillingDocument) => StatementValue;
}

interface StatementTotal {
  label: string;
  amount: number;
  currency: string;
}

export interface BillingStatement {
  title: string;
  period: string;
  dateFieldLabel: string;
  recordCount: number;
  generatedAt: string;
  headers: string[];
  rows: StatementValue[][];
  totals: StatementTotal[];
}

interface BuildStatementOptions {
  type: DocumentType;
  tabLabel: string;
  documents: BillingDocument[];
  dateFieldLabel: string;
  startDate: string;
  endDate: string;
}

export type StatementFormat = 'csv' | 'xlsx' | 'pdf';

const STATEMENT_COLUMNS: Record<DocumentType, StatementColumn[]> = {
  quotation: [
    { label: 'Number', value: (document) => getDocumentNumber('quotation', document) },
    { label: 'Customer', value: (document) => document.customerName || 'N/A' },
    { label: 'Email', value: (document) => document.customerEmail || 'N/A' },
    { label: 'Issue Date', value: (document) => formatDate((document as Quotation).issueDate || document.createdAt) },
    { label: 'Valid Until', value: (document) => formatDate((document as Quotation).validUntil) },
    { label: 'Amount', value: (document) => Number((document as Quotation).totalAmount) || 0 },
    { label: 'Currency', value: (document) => (document as Quotation).currency || CURRENCY_CODE },
    { label: 'Status', value: (document) => getDocumentStatus('quotation', document) || 'N/A' },
  ],
  invoice: [
    { label: 'Number', value: (document) => getDocumentNumber('invoice', document) },
    { label: 'Customer', value: (document) => document.customerName || 'N/A' },
    { label: 'Email', value: (document) => document.customerEmail || 'N/A' },
    { label: 'Issue Date', value: (document) => formatDate((document as Invoice).issueDate || document.createdAt) },
    { label: 'Due Date', value: (document) => formatDate((document as Invoice).dueDate) },
    { label: 'Total', value: (document) => Number((document as Invoice).totalAmount) || 0 },
    { label: 'Paid', value: (document) => Number((document as Invoice).paidAmount) || 0 },
    { label: 'Outstanding', value: (document) => Number((document as Invoice).outstandingAmount) || 0 },
    { label: 'Currency', value: (document) => (document as Invoice).currency || CURRENCY_CODE },
    { label: 'Status', value: (document) => getDocumentStatus('invoice', document) || 'N/A' },
  ],
  receipt: [
    { label: 'Number', value: (document) => getDocumentNumber('receipt', document) },
    { label: 'Customer', value: (document) => document.customerName || 'N/A' },
    { label: 'Email', value: (document) => document.customerEmail || 'N/A' },
    { label: 'Payment Date', value: (document) => formatDate((document as Receipt).paymentDate) },
    { label: 'Method', value: (document) => (document as Receipt).paymentMethod || 'N/A' },
    { label: 'Amount', value: (document) => Number((document as Receipt).amount) || 0 },
    { label: 'Currency', value: (document) => (document as Receipt).currency || CURRENCY_CODE },
    { label: 'Status', value: (document) => getDocumentStatus('receipt', document) || 'N/A' },
  ],
  voucher: [
    { label: 'Number', value: (document) => getDocumentNumber('voucher', document) },
    { label: 'Customer', value: (document) => document.customerName || 'N/A' },
    { label: 'Email', value: (document) => document.customerEmail || 'N/A' },
    { label: 'Package', value: (document) => (document as Voucher).packageDetails?.name || 'N/A' },
    { label: 'Travel Start', value: (document) => formatDate((document as Voucher).travelStartDate) },
    { label: 'Travel End', value: (document) => formatDate((document as Voucher).travelEndDate) },
    { label: 'Status', value: (document) => getDocumentStatus('voucher', document) || 'N/A' },
  ],
  'payment-history': [
    { label: 'Number', value: (document) => getDocumentNumber('payment-history', document) },
    { label: 'Customer', value: (document) => document.customerName || 'N/A' },
    { label: 'Email', value: (document) => document.customerEmail || 'N/A' },
    { label: 'Receipt ID', value: (document) => (document as PaymentHistoryRecord).receiptId || 'N/A' },
    { label: 'Invoice ID', value: (document) => (document as PaymentHistoryRecord).invoiceId || 'N/A' },
    { label: 'Payment Date', value: (document) => formatDate((document as PaymentHistoryRecord).paymentDate) },
    { label: 'Method', value: (document) => (document as PaymentHistoryRecord).paymentMethod || 'N/A' },
    { label: 'Amount', value: (document) => Number((document as PaymentHistoryRecord).amount) || 0 },
    { label: 'Currency', value: (document) => (document as PaymentHistoryRecord).currency || CURRENCY_CODE },
    { label: 'Status', value: (document) => getDocumentStatus('payment-history', document) || 'N/A' },
  ],
};

const TOTAL_FIELDS: Record<DocumentType, { label: string; value: (document: BillingDocument) => number }[]> = {
  quotation: [{ label: 'Quoted total', value: (document) => Number((document as Quotation).totalAmount) || 0 }],
  invoice: [
    { label: 'Total invoiced', value: (document) => Number((document as Invoice).totalAmount) || 0 },
    { label: 'Paid', value: (document) => Number((document as Invoice).paidAmount) || 0 },
    { label: 'Outstanding', value: (document) => Number((document as Invoice).outstandingAmount) || 0 },
  ],
  receipt: [{ label: 'Payments received', value: (document) => Number((document as Receipt).amount) || 0 }],
  voucher: [],
  'payment-history': [{ label: 'Payments recorded', value: (document) => Number((document as PaymentHistoryRecord).amount) || 0 }],
};

function formatInputDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function getPeriod(startDate: string, endDate: string): string {
  if (startDate && endDate) return `${formatInputDate(startDate)} to ${formatInputDate(endDate)}`;
  if (startDate) return `From ${formatInputDate(startDate)} onward`;
  if (endDate) return `Through ${formatInputDate(endDate)}`;
  return 'All dates';
}

function getCurrency(document: BillingDocument): string {
  return (document as BillingDocument & { currency?: string }).currency || CURRENCY_CODE;
}

export function buildBillingStatement(options: BuildStatementOptions): BillingStatement {
  const columns = STATEMENT_COLUMNS[options.type];
  const totalsByCurrency = new Map<string, Map<string, number>>();

  for (const document of options.documents) {
    const currency = getCurrency(document);
    const totals = totalsByCurrency.get(currency) || new Map<string, number>();
    for (const field of TOTAL_FIELDS[options.type]) {
      totals.set(field.label, (totals.get(field.label) || 0) + field.value(document));
    }
    totalsByCurrency.set(currency, totals);
  }

  return {
    title: options.tabLabel,
    period: getPeriod(options.startDate, options.endDate),
    dateFieldLabel: options.dateFieldLabel,
    recordCount: options.documents.length,
    generatedAt: new Date().toLocaleString('en-US'),
    headers: columns.map((column) => column.label),
    rows: options.documents.map((document) => columns.map((column) => column.value(document))),
    totals: [...totalsByCurrency.entries()].flatMap(([currency, totals]) =>
      [...totals.entries()].map(([label, amount]) => ({ label, amount, currency }))
    ),
  };
}

function getStatementGrid(statement: BillingStatement): StatementValue[][] {
  const rows: StatementValue[][] = [
    [statement.title],
    ['Period', statement.period],
    ['Date field', statement.dateFieldLabel],
    ['Records', statement.recordCount],
    ['Generated', statement.generatedAt],
    [],
    statement.headers,
    ...statement.rows,
    [],
    ['Totals'],
  ];
  if (statement.totals.length > 0) {
    rows.push(...statement.totals.map((total) => [total.label, total.amount, total.currency]));
  } else {
    rows.push(['No monetary totals available for this document type']);
  }
  return rows;
}

function csvCell(value: StatementValue): string {
  let text = String(value);
  if (typeof value === 'string' && /^[\s]*[=+@-]/.test(value)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function serializeBillingStatementCsv(statement: BillingStatement): string {
  return `\uFEFF${getStatementGrid(statement).map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

export function getBillingExportBaseName(statement: BillingStatement): string {
  const slug = statement.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const periodSlug = statement.period.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug}-${periodSlug}`;
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function downloadCsv(statement: BillingStatement, fileName: string): Promise<void> {
  downloadBlob(new Blob([serializeBillingStatementCsv(statement)], { type: 'text/csv;charset=utf-8' }), `${fileName}.csv`);
}

async function downloadXlsx(statement: BillingStatement, fileName: string): Promise<void> {
  const XLSX = await import('@e965/xlsx');
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.aoa_to_sheet(getStatementGrid(statement));
  worksheet['!cols'] = statement.headers.map((header) => ({ wch: Math.min(Math.max(header.length + 4, 14), 28) }));
  XLSX.utils.book_append_sheet(workbook, worksheet, statement.title.slice(0, 31));
  XLSX.writeFile(workbook, `${fileName}.xlsx`, { compression: true });
}

async function downloadPdf(statement: BillingStatement, fileName: string): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const left = 40;
  const textWidth = pageWidth - left * 2;
  let y = 42;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text(statement.title, left, y);
  y += 22;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(`Period: ${statement.period}  |  Date field: ${statement.dateFieldLabel}  |  Records: ${statement.recordCount}`, left, y);
  y += 13;
  pdf.text(`Generated: ${statement.generatedAt}`, left, y);
  y += 22;

  for (const row of statement.rows) {
    const title = `${row[0]}  |  ${row[1]}`;
    const detail = statement.headers.slice(2).map((header, index) => `${header}: ${row[index + 2] ?? 'N/A'}`).join('    ');
    const titleLines = pdf.splitTextToSize(title, textWidth);
    const detailLines = pdf.splitTextToSize(detail, textWidth);
    const blockHeight = titleLines.length * 12 + detailLines.length * 11 + 12;
    if (y + blockHeight > pageHeight - 40) {
      pdf.addPage();
      y = 40;
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.text(titleLines, left, y);
    y += titleLines.length * 12;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.text(detailLines, left, y);
    y += detailLines.length * 11 + 8;
    pdf.setDrawColor(220);
    pdf.line(left, y, pageWidth - left, y);
    y += 10;
  }

  if (y > pageHeight - 80) {
    pdf.addPage();
    y = 40;
  }
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('Totals', left, y);
  y += 16;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  const totalLines = statement.totals.length > 0
    ? statement.totals.map((total) => `${total.label}: ${total.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${total.currency}`)
    : ['No monetary totals available for this document type'];
  for (const line of totalLines) {
    if (y > pageHeight - 30) {
      pdf.addPage();
      y = 40;
    }
    pdf.text(line, left, y);
    y += 13;
  }
  pdf.save(`${fileName}.pdf`);
}

export async function downloadBillingStatement(statement: BillingStatement, format: StatementFormat): Promise<void> {
  const fileName = getBillingExportBaseName(statement);
  if (format === 'csv') return downloadCsv(statement, fileName);
  if (format === 'xlsx') return downloadXlsx(statement, fileName);
  return downloadPdf(statement, fileName);
}