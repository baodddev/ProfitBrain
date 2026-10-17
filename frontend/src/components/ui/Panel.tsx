import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface PanelProps {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Bề mặt nội dung: nổi khỏi trang bằng một bậc nền, không viền, không bóng. */
export function Panel({ title, description, actions, className, children }: PanelProps) {
  return (
    <section className={cn('rounded-panel bg-paper-2', className)}>
      {title && (
        <header className="flex flex-col gap-3 px-6 pt-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-display text-ink text-lg font-semibold tracking-tight">{title}</h2>
            {description && <div className="text-muted mt-1 text-sm">{description}</div>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
      )}
      <div className="px-6 py-5">{children}</div>
    </section>
  );
}
