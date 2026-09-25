import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface PanelProps {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Bề mặt nội dung: viền mảnh, không đổ bóng; phần đầu (nếu có) ngăn với thân bằng một đường kẻ. */
export function Panel({ title, description, actions, className, children }: PanelProps) {
  return (
    <section className={cn('rounded-panel border-rule bg-paper-2 border', className)}>
      {title && (
        <header className="border-rule flex flex-col gap-3 border-b px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-display text-ink text-base font-semibold tracking-tight">{title}</h2>
            {description && <div className="text-muted mt-0.5 text-sm">{description}</div>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
      )}
      <div className="px-5 py-5">{children}</div>
    </section>
  );
}
