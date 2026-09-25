import type { ReactNode } from 'react';

export interface PageStat {
  label: string;
  value: ReactNode;
}

/**
 * Đầu trang: breadcrumb mono → tiêu đề Space Grotesk (+ hành động) → mô tả → dải chỉ số.
 * Chỉ số chỉ dùng số liệu thật; chưa có thì truyền `—`.
 */
export function PageHeader({
  title,
  breadcrumb,
  description,
  actions,
  stats,
}: {
  title: string;
  breadcrumb?: string[];
  description?: ReactNode;
  actions?: ReactNode;
  stats?: PageStat[];
}) {
  return (
    <div className="border-rule mb-8 border-b pb-6">
      {breadcrumb && breadcrumb.length > 0 && (
        <nav aria-label="Vị trí trang" className="mb-3">
          <ol className="text-label text-muted flex flex-wrap items-center gap-x-2 font-mono uppercase">
            {breadcrumb.map((item, i) => (
              <li key={item} className="flex items-center gap-2">
                {i > 0 && (
                  <span aria-hidden className="text-rule-2">
                    /
                  </span>
                )}
                <span className={i === breadcrumb.length - 1 ? 'text-ink-2' : undefined}>{item}</span>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-title text-ink font-semibold [overflow-wrap:anywhere]">{title}</h1>
          {description && (
            <div className="text-muted mt-2 max-w-prose text-sm leading-relaxed">{description}</div>
          )}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {stats && stats.length > 0 && (
        <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4">
          {stats.map((s) => (
            // Chỉ số đầu tiên mang vạch cobalt; dt đứng trước dd trong DOM, đảo thứ tự bằng flex
            <div
              key={s.label}
              className="border-rule-2 first:border-accent flex min-w-0 flex-col-reverse border-l-2 pl-3"
            >
              <dt className="text-label text-muted mt-1 font-mono uppercase">{s.label}</dt>
              <dd className="text-readout text-ink font-mono font-medium">{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
