export function formatChartLegendLabel(value: unknown): string {
  return String(value ?? 'Unknown')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}