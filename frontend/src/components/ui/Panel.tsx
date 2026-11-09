import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface PanelProps {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Bề mặt nội dung chuẩn Cobalt v3: tách lớp bằng nền paper-2, viền mảnh 1px và header phân tách rõ ràng. */
export function Panel({ title, description, actions, className, children }: PanelProps) {
  return (
    <section className={cn('rounded-panel border-rule/80 bg-paper-2 shadow-lift border', className)}>
      {title && (
        <header className="border-rule/70 flex flex-col gap-3 border-b px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-display text-ink text-lg font-semibold tracking-tight">{title}</h2>
            {description && <div className="text-muted mt-0.5 text-sm">{description}</div>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="px-6 py-5">{children}</div>
    </section>
  );
}
