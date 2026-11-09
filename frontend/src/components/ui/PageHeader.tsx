import type { ReactNode } from 'react';

export interface PageStat {
  label: string;
  value: ReactNode;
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
    <div className="mb-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-title text-ink font-semibold [overflow-wrap:anywhere]">{title}</h1>
          {description && (
            <div className="text-ink-2 mt-2.5 max-w-2xl text-sm leading-relaxed">{description}</div>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {stats && stats.length > 0 && (
        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {stats.map((s) => (
            // dt đứng trước dd trong DOM, đảo thứ tự bằng flex để số nằm trên
            <div
              key={s.label}
              className="rounded-panel border-rule/80 bg-paper-2 shadow-lift flex min-w-0 flex-col-reverse justify-between border px-4 py-3.5"
            >
              <dt className="text-label text-muted mt-1.5 font-medium">{s.label}</dt>
              <dd className="font-display text-ink truncate text-2xl font-semibold tracking-tight">
                {s.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
