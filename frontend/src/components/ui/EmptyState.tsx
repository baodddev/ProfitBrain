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
        'rounded-panel border-rule/80 bg-paper-2 shadow-lift flex flex-col items-start border px-6 py-10 sm:px-10 sm:py-12',
        className,
      )}
    >
      {Icon && (
        <div className="bg-accent-wash border-accent/20 text-accent rounded-panel mb-5 flex size-12 items-center justify-center border">
          <Icon aria-hidden className="size-6" strokeWidth={1.85} />
        </div>
      )}
      {eyebrow && (
        <p className="text-accent mb-1 text-[11px] font-semibold tracking-wider uppercase">{eyebrow}</p>
      )}
      <p className="font-display text-ink text-xl font-semibold tracking-tight">{title}</p>
      {description && <div className="text-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{description}</div>}
      {action && <div className="mt-6 flex flex-wrap items-center gap-3">{action}</div>}
    </div>
  );
}
