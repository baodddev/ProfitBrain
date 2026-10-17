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
    <div className="mb-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-title text-ink font-semibold [overflow-wrap:anywhere]">{title}</h1>
          {description && <div className="text-ink-2 mt-3 max-w-prose leading-relaxed">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {stats && stats.length > 0 && (
        <dl className="mt-8 flex flex-wrap gap-x-12 gap-y-5">
          {stats.map((s) => (
            // dt đứng trước dd trong DOM, đảo thứ tự bằng flex để số nằm trên
            <div key={s.label} className="flex min-w-0 flex-col-reverse">
              <dt className="text-label text-muted mt-1.5">{s.label}</dt>
              <dd className="font-display text-readout text-ink font-medium">{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
