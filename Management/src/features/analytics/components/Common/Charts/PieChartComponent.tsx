import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { chartTooltipStyle, CHART_PALETTE } from '../chartTheme';
import { formatChartLegendLabel } from './formatChartLegendLabel';

export const DEFAULT_PIE_COLORS = CHART_PALETTE;

interface PieChartComponentProps {
  data: Record<string, any>[];
  dataKey?: string;
  nameKey?: string;
  height?: number;
  colors?: string[];
  legendProps?: Record<string, unknown> | false;
  pieProps?: Record<string, unknown>;
  tooltipFormatter?: (value: any) => string;
  labelFormatter?: (label: any) => string;
  totalFormatter?: (total: number) => string;
  totalPosition?: 'center' | 'outside';
}

const PieChartComponent = ({
  data,
  dataKey = 'value',
  nameKey = 'name',
  height = 300,
  colors = DEFAULT_PIE_COLORS,
  legendProps = {},
  pieProps = {},
  tooltipFormatter,
  totalFormatter = (value) => `${value}`,
  totalPosition = 'center',
}: PieChartComponentProps) => {
  const total = data.reduce((sum, item) => sum + (item[dataKey] || 0), 0);
  const formattedTotal = totalFormatter(total);
  const totalSizeClass = formattedTotal.length > 13
    ? 'text-xs'
    : formattedTotal.length > 10
      ? 'text-sm'
      : formattedTotal.length > 8
        ? 'text-base'
        : 'text-xl';

  const shouldRenderLegend = legendProps !== false;

  return (
    <div className={totalPosition === 'outside' ? 'flex h-full flex-col gap-2' : 'flex h-full items-center justify-center gap-6'}>
      {totalPosition === 'outside' && (
        <div className="flex items-baseline justify-center gap-2 border-b border-border/70 pb-2">
          <span className="text-xs font-medium text-muted-foreground">Total</span>
          <span className="max-w-full break-words text-center font-mono text-lg font-semibold tabular-nums text-foreground">{formattedTotal}</span>
        </div>
      )}
      <div className={totalPosition === 'outside' ? 'flex min-h-0 flex-1 flex-col items-center justify-center gap-6 sm:flex-row' : 'flex flex-col items-center justify-center gap-6 sm:flex-row'}>
      {/* Chart */}
      <div className="relative" style={{ width: height * 0.8, height: height * 0.9 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey={dataKey}
              cx="50%"
              cy="50%"
              innerRadius="55%"
              outerRadius="85%"
              paddingAngle={2}
              stroke="none"
              {...pieProps}
            >
              {data.map((_entry, index) => (
                <Cell key={`cell-${index}`} fill={colors[index % colors.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={tooltipFormatter || ((value) => `${value}`)}
              contentStyle={chartTooltipStyle}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* Center Label */}
        {totalPosition === 'center' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className={`max-w-[88%] whitespace-nowrap text-center font-mono font-semibold leading-tight tabular-nums text-foreground ${totalSizeClass}`}>{formattedTotal}</span>
            <span className="text-xs text-muted-foreground">Total</span>
          </div>
        )}
      </div>

      {/* Legend */}
      {shouldRenderLegend && (
        <div className="flex w-full min-w-0 flex-col gap-2 pr-2 sm:w-[min(42%,240px)]">
          {data.map((item, index) => (
            <div key={`legend-${index}`} className="flex min-w-0 items-start gap-2.5">
              <div
                className="mt-1 h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: colors[index % colors.length] }}
              />
              <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                <span className="min-w-0 whitespace-normal break-words text-sm text-muted-foreground" title={String(item[nameKey] ?? '')}>
                  {formatChartLegendLabel(item[nameKey])}
                </span>
                <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-foreground">
                  {item[dataKey]}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      </div>
    </div>
  );
};

export default PieChartComponent;
