import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface PanelProps {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Panel({ title, description, actions, className, children }: PanelProps) {
  return (
    <section className={cn('rounded-panel border-rule bg-paper-2 min-w-0 border', className)}>
      {title && (
        <header className="border-rule flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-ink text-section font-bold [overflow-wrap:anywhere]">{title}</h2>
            {description && <div className="text-ink-2 text-caption mt-1.5 max-w-prose">{description}</div>}
          </div>
          {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="px-4 py-5 sm:px-5">{children}</div>
    </section>
  );
}
