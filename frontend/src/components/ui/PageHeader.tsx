import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface PageStat {
  label: string;
  value: ReactNode;
  detail?: string;
}

/**
 * Đầu mỗi trang giữ một h1. Trang chi tiết nhấn tên bản ghi hoặc tác vụ.
 */
export function PageHeader({
  title,
  description,
  actions,
  stats,
  detail = false,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  stats?: PageStat[];
  detail?: boolean;
}) {
  return (
    <header className="mb-5 md:mb-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-[min(100%,22rem)]">
          <h1
            className={cn(
              'text-ink font-bold [overflow-wrap:anywhere]',
              detail ? 'text-2xl leading-tight tracking-tight sm:text-3xl' : 'text-section',
            )}
          >
            {title}
          </h1>
          {description && (
            <div className="text-ink-2 mt-1 max-w-prose text-sm leading-relaxed">{description}</div>
          )}
        </div>
        {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {stats && stats.length > 0 && (
        <dl className="rounded-panel border-rule bg-rule mt-3 grid grid-cols-2 gap-px overflow-hidden border sm:mt-4 lg:flex lg:flex-wrap">
          {stats.map((s) => (
            <div
              key={s.label}
              className="bg-paper-2 flex min-w-0 flex-1 flex-col px-4 py-3.5 last:odd:col-span-2 lg:px-5"
            >
              <dt className="text-ink-2 text-label font-semibold">{s.label}</dt>
              <dd className="font-display text-ink mt-1.5 text-[clamp(1.5rem,1.17rem+1vw,2.2rem)] leading-tight font-semibold tracking-tight [overflow-wrap:anywhere]">
                {s.value}
              </dd>
              {s.detail && <dd className="text-muted text-caption mt-1">{s.detail}</dd>}
            </div>
          ))}
        </dl>
      )}
    </header>
  );
}
