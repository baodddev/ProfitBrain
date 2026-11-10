import { ArrowDownRight, ArrowUpRight, Minus, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatNumber, formatShort } from '@/lib/format';
import { KPI_CATALOG, type KpiFormat } from './kpiCatalog';
import { kpiChange } from './kpiChange';
import type { KpiSummary } from './types';

const TONE = {
  up: 'bg-success-wash text-success',
  down: 'bg-danger-wash text-danger',
  flat: 'bg-paper-3 text-muted',
} as const;
const UNIT = { currency: '\u00a0₫', percent: '%', count: '' } as const;

const display = (value: number, format: KpiFormat) =>
  format === 'currency' ? formatShort(value) : formatNumber(value);

type Metric = KpiSummary['kpis'][number];

function MetricValue({ metric }: { metric: Metric }) {
  const { label, format } = KPI_CATALOG[metric.code];
  return (
    <span title={`${label}: ${formatNumber(metric.value)}${UNIT[format]}`}>
      <span>{display(metric.value, format)}</span>
      <span className="text-[0.62em] font-medium opacity-80">{UNIT[format]}</span>
    </span>
  );
}

function MetricComparison({ metric, previousRevenue }: { metric: Metric; previousRevenue?: number }) {
  const { format } = KPI_CATALOG[metric.code];
  const change = kpiChange(metric.code, metric.value, metric.previous, previousRevenue);
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed">
      {change && (
        <span
          className={cn(
            'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-semibold [&_svg]:size-3.5',
            TONE[change.direction],
          )}
        >
          {change.direction === 'up' ? (
            <ArrowUpRight aria-hidden />
          ) : change.direction === 'down' ? (
            <ArrowDownRight aria-hidden />
          ) : (
            <Minus aria-hidden />
          )}
          {change.text}
        </span>
      )}
      <span>
        So với kỳ trước ({display(metric.previous, format)}
        {UNIT[format]})
      </span>
    </p>
  );
}

export function RevenueSpotlight({ summary }: { summary: KpiSummary }) {
  const revenue = summary.kpis.find((metric) => metric.code === 'revenue');
  if (!revenue) return null;

  return (
    <section
      aria-labelledby="dashboard-revenue"
      className="spotlight-surface rounded-panel @container relative flex min-w-0 flex-col justify-between gap-5 overflow-hidden px-6 py-6 lg:px-7 xl:min-h-[26rem]"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="dashboard-revenue" className="text-spotlight-muted text-base font-semibold">
          {KPI_CATALOG.revenue.label}
        </h2>
        <span
          aria-hidden
          className="border-spotlight-muted/25 grid size-9 place-items-center rounded-full border"
        >
          <TrendingUp className="size-4" />
        </span>
      </div>
      <div>
        <p className="font-display text-[clamp(2.65rem,16cqi,4.55rem)] leading-[1.02] font-semibold tracking-tight [overflow-wrap:anywhere]">
          <MetricValue metric={revenue} />
        </p>
        <p className="text-spotlight-muted mt-2 text-sm">{KPI_CATALOG.revenue.description}</p>
      </div>
      <div className="border-spotlight-muted/25 text-spotlight-muted border-t pt-4">
        <MetricComparison metric={revenue} />
      </div>
    </section>
  );
}

export function KpiCards({ summary }: { summary: KpiSummary }) {
  const previousRevenue = summary.kpis.find((metric) => metric.code === 'revenue')?.previous;
  return (
    <ul aria-label="Các chỉ số kinh doanh" className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
      {summary.kpis
        .filter((metric) => metric.code !== 'revenue')
        .map((metric) => {
          const meta = KPI_CATALOG[metric.code];
          return (
            <li
              key={metric.code}
              title={meta.description}
              className="rounded-panel border-rule bg-paper-2 min-w-0 border px-3.5 py-4 sm:px-4"
            >
              <p className="text-ink-2 text-caption min-h-[2lh] font-semibold">{meta.label}</p>
              <p className="font-display text-ink mt-1.5 mb-2 text-2xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] xl:text-[1.7rem]">
                <MetricValue metric={metric} />
              </p>
              <div className="text-muted">
                <MetricComparison metric={metric} previousRevenue={previousRevenue} />
              </div>
            </li>
          );
        })}
    </ul>
  );
}
