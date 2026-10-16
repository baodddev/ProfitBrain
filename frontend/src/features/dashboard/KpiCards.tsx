import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { KPI_CATALOG } from './kpiCatalog';
import { kpiChange } from './kpiChange';
import type { KpiSummary } from './types';

const UNIT = { currency: '₫', percent: '%', count: '' } as const;
const ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus } as const;
const TONE = { up: 'text-success', down: 'text-danger', flat: 'text-muted' } as const;

/** 7 thẻ KPI; số liệu kỳ trước nằm trong chú thích để đọc được không cần màu. */
export function KpiCards({ summary }: { summary: KpiSummary }) {
  const previousRevenue = summary.kpis.find((k) => k.code === 'revenue')?.previous;
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
      {summary.kpis.map((k) => {
        const meta = KPI_CATALOG[k.code];
        const change = kpiChange(k.code, k.value, k.previous, previousRevenue);
        const Icon = change && ICON[change.direction];
        return (
          <li
            key={k.code}
            className="rounded-panel border-rule bg-paper-2 flex min-w-0 flex-col border px-4 py-3"
          >
            <span className="text-label text-muted font-mono uppercase">{meta.label}</span>
            <span className="text-readout text-ink mt-1 font-mono font-medium [overflow-wrap:anywhere]">
              <span>{formatNumber(k.value)}</span>
              {UNIT[meta.format] && <span className="text-muted ml-1 text-sm">{UNIT[meta.format]}</span>}
            </span>
            <span className="text-muted mt-1 text-xs">
              {change && Icon ? (
                <span className={cn('inline-flex items-center gap-0.5 font-medium', TONE[change.direction])}>
                  <Icon aria-hidden className="size-3.5" />
                  {change.text}
                </span>
              ) : (
                <span>—</span>
              )}{' '}
              so với kỳ trước ({formatNumber(k.previous)})
            </span>
          </li>
        );
      })}
    </ul>
  );
}
