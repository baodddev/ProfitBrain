import {
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  Package,
  Percent,
  Receipt,
  ShoppingBag,
  Tag,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatNumber, formatShort } from '@/lib/format';
import { KPI_CATALOG, type KpiFormat } from './kpiCatalog';
import { kpiChange } from './kpiChange';
import type { KpiCode, KpiSummary } from './types';

const ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus } as const;
const TONE_BADGE = {
  up: 'bg-success-wash text-success',
  down: 'bg-danger-wash text-danger',
  flat: 'bg-paper-3 text-muted',
} as const;

const KPI_ICON: Record<KpiCode, LucideIcon> = {
  revenue: TrendingUp,
  gross_profit: Wallet,
  gross_margin_pct: Percent,
  orders: ShoppingBag,
  units: Package,
  discount: Tag,
  avg_order_value: Receipt,
};

const UNIT = { currency: ' ₫', percent: '%', count: '' } as const;

/** Số đọc nhanh trên thẻ ("259,07 tỷ" + "₫"); số đầy đủ nằm trong title. */
const display = (v: number, format: KpiFormat) => (format === 'currency' ? formatShort(v) : formatNumber(v));

/** 7 thẻ KPI chuẩn Cobalt v3: thẻ Doanh thu dẫn đầu (Hero Cobalt rộng gấp đôi, tương thích Sáng/Tối); kèm icon ngữ nghĩa và pill biến động. */
export function KpiCards({ summary }: { summary: KpiSummary }) {
  const previousRevenue = summary.kpis.find((k) => k.code === 'revenue')?.previous;
  return (
    <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
      {summary.kpis.map((k, i) => {
        const meta = KPI_CATALOG[k.code];
        const change = kpiChange(k.code, k.value, k.previous, previousRevenue);
        const TrendIcon = change && ICON[change.direction];
        const MetricIcon = KPI_ICON[k.code];
        const lead = i === 0;
        const ratioPct =
          k.previous > 0 ? Math.min(100, Math.round((k.value / (k.value + k.previous)) * 100)) : 100;

        return (
          <li
            key={k.code}
            title={meta.description}
            className={cn(
              'rounded-panel shadow-lift relative flex min-w-0 flex-col justify-between overflow-hidden border px-5 py-4.5',
              lead
                ? 'border-accent/40 bg-accent-wash/35 before:bg-accent before:absolute before:inset-x-0 before:top-0 before:h-1 sm:col-span-2'
                : 'border-rule/80 bg-paper-2',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-ink-2 truncate text-sm font-medium">{meta.label}</span>
                {lead && (
                  <span className="bg-accent text-accent-ink rounded-tag hidden px-2 py-0.5 text-[11px] font-semibold sm:inline-block">
                    Chỉ số chính
                  </span>
                )}
              </div>
              <span
                aria-hidden
                className={cn(
                  'rounded-control flex size-8 shrink-0 items-center justify-center border',
                  lead
                    ? 'border-accent/30 bg-accent-wash text-accent'
                    : 'border-rule/70 bg-paper-3/80 text-accent',
                )}
              >
                <MetricIcon className="size-4" />
              </span>
            </div>

            <div className="my-3">
              <span
                title={`${meta.label}: ${formatNumber(k.value)}${UNIT[meta.format]}`}
                className={cn(
                  'font-display text-ink block font-semibold tracking-tight whitespace-nowrap',
                  lead ? 'text-4xl leading-none sm:text-5xl' : 'text-readout',
                )}
              >
                <span>{display(k.value, meta.format)}</span>
                <span className="text-muted text-[0.58em] font-medium">{UNIT[meta.format]}</span>
              </span>
              {lead && <p className="text-muted mt-1.5 text-xs">{meta.description}</p>}
            </div>

            <div className="border-rule/60 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <span className="text-label text-muted flex flex-wrap items-center gap-1.5">
                {change && TrendIcon ? (
                  <span
                    className={cn(
                      'rounded-tag inline-flex items-center gap-0.5 px-1.5 py-0.5 text-xs font-semibold',
                      TONE_BADGE[change.direction],
                    )}
                  >
                    <TrendIcon aria-hidden className="size-3.5" />
                    <span>{change.text}</span>
                  </span>
                ) : (
                  <span className="bg-paper-3 text-muted rounded-tag px-1.5 py-0.5 text-xs font-medium">
                    —
                  </span>
                )}
                <span>
                  so với kỳ trước ({display(k.previous, meta.format)}
                  {UNIT[meta.format]})
                </span>
              </span>

              {lead && (
                <div
                  aria-hidden
                  className="bg-paper-3 hidden h-1.5 w-24 overflow-hidden rounded-full sm:block"
                >
                  <div className="bg-accent h-full rounded-full" style={{ width: `${ratioPct}%` }} />
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
