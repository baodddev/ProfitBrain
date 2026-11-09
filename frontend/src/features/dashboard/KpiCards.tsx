import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatNumber, formatShort } from '@/lib/format';
import { KPI_CATALOG, type KpiFormat } from './kpiCatalog';
import { kpiChange } from './kpiChange';
import type { KpiSummary } from './types';

const ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus } as const;
const TONE = { up: 'text-success', down: 'text-danger', flat: 'text-muted' } as const;

const UNIT = { currency: ' ₫', percent: '%', count: '' } as const;

/** Số đọc nhanh trên thẻ ("259,07 tỷ" + "₫"); số đầy đủ nằm trong title. */
const display = (v: number, format: KpiFormat) => (format === 'currency' ? formatShort(v) : formatNumber(v));

/** 7 thẻ KPI, doanh thu dẫn đầu (khối than đảo màu, rộng gấp đôi); số kỳ trước nằm trong chú thích để đọc được không cần màu. */
export function KpiCards({ summary }: { summary: KpiSummary }) {
  const previousRevenue = summary.kpis.find((k) => k.code === 'revenue')?.previous;
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {summary.kpis.map((k, i) => {
        const meta = KPI_CATALOG[k.code];
        const change = kpiChange(k.code, k.value, k.previous, previousRevenue);
        const Icon = change && ICON[change.direction];
        const lead = i === 0;
        return (
          <li
            key={k.code}
            title={meta.description}
            className={cn(
              'rounded-panel flex min-w-0 flex-col px-5 py-5',
              lead ? 'bg-ink text-paper-2 sm:col-span-2' : 'bg-paper-2',
            )}
          >
            <span
              title={`${meta.label}: ${formatNumber(k.value)}${UNIT[meta.format]}`}
              className={cn(
                'font-display font-medium tracking-tight whitespace-nowrap',
                lead ? 'text-5xl leading-none' : 'text-ink text-readout',
              )}
            >
              <span>{display(k.value, meta.format)}</span>
              <span className={cn('text-[0.6em]', !lead && 'text-muted')}>{UNIT[meta.format]}</span>
            </span>
            <span className={cn('mt-2 text-[15px] font-medium', !lead && 'text-ink')}>{meta.label}</span>
            <span className={cn('text-label mt-3', !lead && 'text-muted')}>
              {change && Icon ? (
                <span
                  className={cn(
                    'inline-flex items-center gap-0.5 font-medium',
                    !lead && TONE[change.direction],
                  )}
                >
                  <Icon aria-hidden className="size-3.5" />
                  {change.text}
                </span>
              ) : (
                <span>—</span>
              )}{' '}
              so với kỳ trước ({display(k.previous, meta.format)}
              {UNIT[meta.format]})
            </span>
          </li>
        );
      })}
    </ul>
  );
}
