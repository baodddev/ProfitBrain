import type { ReactNode } from 'react';
import { Spinner } from './Spinner';
import { Wordmark } from './Wordmark';

export function FullPageSpinner({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="text-muted flex min-h-screen items-center justify-center gap-3 px-4 text-sm"
    >
      <Spinner className="text-accent" />
      <span>{label}</span>
    </div>
  );
}

export function FullPageMessage({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Wordmark className="mb-6" />
        <div className="rounded-panel border-rule bg-paper-2 border p-6 sm:p-8">
          <h1 className="font-display text-ink text-xl font-semibold tracking-tight">{title}</h1>
          {description && <div className="text-ink-2 mt-2 text-sm leading-relaxed">{description}</div>}
          {action && <div className="mt-6">{action}</div>}
        </div>
      </div>
    </div>
  );
}
