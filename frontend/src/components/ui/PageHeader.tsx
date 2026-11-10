import type { ReactNode } from 'react';

export interface PageStat {
  label: string;
  value: ReactNode;
  detail?: string;
}

/**
 * Đầu trang: tiêu đề lớn (+ hành động) → mô tả → dải chỉ số (số lớn, nhãn bên dưới).
 * Chỉ số chỉ dùng số liệu thật; chưa có thì truyền `—`.
 */
export function PageHeader({
  title,
  description,
  actions,
  stats,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  stats?: PageStat[];
}) {
  return (
    <header className="mb-6 sm:mb-7">
      <div className="border-rule flex flex-col gap-4 border-b pb-4 sm:flex-row sm:items-end sm:justify-between sm:pb-5">
        <div className="min-w-0">
          <h1 className="text-title text-ink font-sans font-bold [overflow-wrap:anywhere]">{title}</h1>
          {description && (
            <div className="text-ink-2 mt-2.5 max-w-prose text-sm leading-relaxed sm:text-base">
              {description}
            </div>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:max-w-[44%] sm:justify-end">
            {actions}
          </div>
        )}
      </div>
      {stats && stats.length > 0 && (
        <dl className="rounded-panel border-rule bg-rule mt-4 grid grid-cols-2 gap-px overflow-hidden border lg:flex lg:flex-wrap">
          {stats.map((s) => (
            // dt đứng trước dd trong DOM, đảo thứ tự bằng flex để số nằm trên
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
