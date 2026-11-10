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
    <header className="border-rule mb-5 border-b pb-4 sm:mb-6 sm:pb-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-title text-ink font-semibold [overflow-wrap:anywhere]">{title}</h1>
          {description && (
            <div className="text-muted mt-2 max-w-2xl text-sm leading-relaxed sm:text-[15px]">
              {description}
            </div>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {stats && stats.length > 0 && (
        <dl className="divide-rule mt-5 flex flex-wrap items-center gap-y-3 divide-x">
          {stats.map((s) => (
            // dt đứng trước dd trong DOM, đảo thứ tự bằng flex để số nằm trên
            <div
              key={s.label}
              className="flex min-w-0 flex-col-reverse justify-between px-4 first:pl-0 sm:px-6"
            >
              <dt className="text-muted mt-0.5 text-xs font-medium">{s.label}</dt>
              <dd className="font-display text-ink text-2xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere]">
                {s.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </header>
  );
}
