import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface EmptyStateProps {
  icon?: LucideIcon;
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, eyebrow, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'empty-surface rounded-panel border-rule bg-paper-2 flex min-h-56 flex-col items-start justify-center border px-5 py-8 sm:px-8 sm:py-10',
        className,
      )}
    >
      {Icon && (
        <div className="bg-accent-wash text-accent-strong mb-4 grid size-11 place-items-center rounded-full">
          <Icon aria-hidden className="size-6" strokeWidth={1.85} />
        </div>
      )}
      {eyebrow && (
        <p className="text-accent mb-1 text-[11px] font-semibold tracking-wider uppercase">{eyebrow}</p>
      )}
      <p className="font-display text-ink text-xl leading-tight font-semibold tracking-tight sm:text-2xl">
        {title}
      </p>
      {description && <div className="text-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{description}</div>}
      {action && <div className="mt-6 flex flex-wrap items-center gap-3">{action}</div>}
    </div>
  );
}
