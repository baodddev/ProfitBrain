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
        <header className="border-rule flex flex-col gap-3 border-b px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="font-display text-ink text-lg leading-tight font-semibold tracking-tight [overflow-wrap:anywhere]">
              {title}
            </h2>
            {description && <div className="text-muted mt-0.5 text-sm">{description}</div>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="px-4 py-5 sm:px-5">{children}</div>
    </section>
  );
}
