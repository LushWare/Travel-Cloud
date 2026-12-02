import { CHART_PALETTE } from '../Common/chartTheme';

interface SalesRepPerformanceEntry {
  rep: string;
  sales: number;
  conversion: number;
}

interface SalesRepPerformanceChartProps {
  data: SalesRepPerformanceEntry[];
}

const formatMetric = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 1 });

export default function SalesRepPerformanceChart({ data }: SalesRepPerformanceChartProps) {
  const representatives = data
    .map((item) => ({
      rep: item.rep || 'Unassigned',
      sales: Number(item.sales) || 0,
      conversion: Number(item.conversion) || 0,
    }))
    .sort((left, right) => right.sales - left.sales || right.conversion - left.conversion || left.rep.localeCompare(right.rep));
  const maxSales = Math.max(1, ...representatives.map((item) => item.sales));

  return (
    <div
      role="region"
      aria-label="Sales representative performance"
      className={representatives.length > 6 ? 'max-h-[360px] overflow-y-auto pr-1' : undefined}
    >
      <table className="w-full table-fixed border-separate border-spacing-y-1 text-left">
        <thead className="sticky top-0 z-10 bg-background">
          <tr className="text-xs font-medium text-muted-foreground">
            <th scope="col" className="w-[30%] pb-2 pr-2">Representative</th>
            <th scope="col" className="w-[35%] px-2 pb-2">Sales</th>
            <th scope="col" className="w-[35%] pl-2 pb-2">Conversion</th>
          </tr>
        </thead>
        <tbody>
          {representatives.map((item) => {
            const salesWidth = Math.min(100, Math.max(0, (item.sales / maxSales) * 100));
            const conversionWidth = Math.min(100, Math.max(0, item.conversion));

            return (
              <tr key={item.rep} className="text-sm">
                <th scope="row" title={item.rep} className="max-w-0 truncate py-1 pr-2 font-medium text-foreground">
                  {item.rep}
                </th>
                <td className="px-2 py-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <div className="h-full rounded-full" style={{ width: `${salesWidth}%`, backgroundColor: CHART_PALETTE[0] }} />
                    </div>
                    <span className="w-8 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{formatMetric(item.sales)}</span>
                  </div>
                </td>
                <td className="py-1 pl-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <div className="h-full rounded-full" style={{ width: `${conversionWidth}%`, backgroundColor: CHART_PALETTE[1] }} />
                    </div>
                    <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{formatMetric(item.conversion)}%</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}