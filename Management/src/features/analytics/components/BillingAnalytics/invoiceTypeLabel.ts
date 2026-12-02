export function formatInvoiceTypeName(value: unknown): string {
  return String(value || 'Unknown')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}