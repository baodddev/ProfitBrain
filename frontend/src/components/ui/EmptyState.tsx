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
    <div className="rounded-panel bg-paper-2 flex flex-col items-start px-6 py-12 sm:px-10">
      {Icon && <Icon aria-hidden className="text-accent mb-5 size-7" strokeWidth={1.75} />}
      <p className="font-display text-ink text-xl font-semibold tracking-tight">{title}</p>
      {description && <div className="text-ink-2 mt-2 max-w-md leading-relaxed">{description}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
