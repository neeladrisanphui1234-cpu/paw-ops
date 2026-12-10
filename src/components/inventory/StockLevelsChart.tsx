import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, BarChart3 } from 'lucide-react';
import type { InventoryItem } from '../../types';

interface StockLevelsChartProps {
  items: InventoryItem[];
  darkMode: boolean;
}

interface ChartDatum {
  id: string;
  shortName: string;
  fullName: string;
  category: string;
  stock: number;
  minThreshold: number;
  isLow: boolean;
}

function truncateLabel(name: string, maxLen = 14): string {
  const cleaned = name.replace(/\s*\([^)]*\)\s*/g, '').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartDatum }>;
}

function StockTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;

  return (
    <div className="rounded-xl bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-700 shadow-lg px-3.5 py-2.5 text-xs space-y-1.5 max-w-[240px]">
      <div className="space-y-0.5">
        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
          {item.id} · {item.category}
        </p>
        <p className="font-bold text-slate-900 dark:text-white leading-snug">{item.fullName}</p>
      </div>

      <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500 dark:text-slate-400">On Shelf</span>
          <span
            className={`font-bold ${
              item.isLow ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'
            }`}
          >
            {item.stock} units
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500 dark:text-slate-400">Min Threshold</span>
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            {item.minThreshold} units
          </span>
        </div>
      </div>

      <div
        className={`pt-1 flex items-center gap-1.5 text-[11px] font-bold ${
          item.isLow ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
        }`}
      >
        {item.isLow && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
        <span>{item.isLow ? 'Reorder needed (at or below min)' : 'Healthy stock level'}</span>
      </div>
    </div>
  );
}

export default function StockLevelsChart({ items, darkMode }: StockLevelsChartProps) {
  const chartData = useMemo<ChartDatum[]>(
    () =>
      items.map((item) => ({
        id: item.id,
        shortName: truncateLabel(item.name, 14),
        fullName: item.name,
        category: item.category,
        stock: item.stock,
        minThreshold: item.minThreshold,
        isLow: item.stock <= item.minThreshold,
      })),
    [items]
  );

  const lowCount = useMemo(() => chartData.filter((d) => d.isLow).length, [chartData]);
  const maxVal = useMemo(() => {
    const peak = chartData.reduce((acc, d) => Math.max(acc, d.stock, d.minThreshold), 5);
    return Math.ceil((peak + 2) / 2) * 2;
  }, [chartData]);

  if (chartData.length === 0) return null;

  const gridStroke = darkMode ? '#1E293B' : '#E2E8F0';
  const axisStroke = darkMode ? '#94A3B8' : '#64748B';
  const thresholdFill = darkMode ? '#334155' : '#CBD5E1';
  const healthyFill = '#FC8019';
  const lowFill = '#EF4444';

  return (
    <section
      aria-label="Inventory stock levels chart"
      className="bg-white dark:bg-[#161B22] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-none space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 className="w-4 h-4 text-[#FC8019] shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
            Stock Levels vs. Reorder Threshold
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#FC8019] shrink-0" aria-hidden="true" />
            <span>Healthy</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-500 shrink-0" aria-hidden="true" />
            <span className={lowCount > 0 ? 'font-semibold text-red-600 dark:text-red-400' : ''}>
              At/Below Min ({lowCount})
            </span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600 shrink-0"
              aria-hidden="true"
            />
            <span>Min Threshold</span>
          </span>
        </div>
      </div>

      <div className="w-full h-56 sm:h-60">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 8, left: -18, bottom: 4 }}
            barGap={4}
            barCategoryGap="24%"
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
            <XAxis
              dataKey="shortName"
              tick={{ fill: axisStroke, fontSize: 11, fontWeight: 600 }}
              axisLine={{ stroke: gridStroke }}
              tickLine={false}
              interval={0}
              height={32}
            />
            <YAxis
              allowDecimals={false}
              domain={[0, maxVal]}
              tick={{ fill: axisStroke, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              content={<StockTooltip />}
              cursor={{
                fill: darkMode ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)',
                radius: 8,
              }}
            />
            <Bar
              dataKey="stock"
              name="On Shelf"
              radius={[6, 6, 2, 2]}
              maxBarSize={42}
              isAnimationActive={true}
              animationDuration={280}
            >
              {chartData.map((entry) => (
                <Cell key={entry.id} fill={entry.isLow ? lowFill : healthyFill} />
              ))}
            </Bar>
            <Bar
              dataKey="minThreshold"
              name="Min Threshold"
              fill={thresholdFill}
              radius={[6, 6, 2, 2]}
              maxBarSize={20}
              isAnimationActive={true}
              animationDuration={280}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
