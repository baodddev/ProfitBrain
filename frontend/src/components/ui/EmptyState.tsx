import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="rounded-panel border-rule-2 bg-paper-2 flex flex-col items-start border border-dashed px-6 py-10 sm:px-8">
      {Icon && (
        <span className="rounded-control border-rule bg-paper mb-4 grid size-9 place-items-center border">
          <Icon aria-hidden className="text-muted size-4" />
        </span>
      )}
      <p className="font-display text-ink text-base font-semibold">{title}</p>
      {description && <div className="text-muted mt-1 max-w-md text-sm leading-relaxed">{description}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
