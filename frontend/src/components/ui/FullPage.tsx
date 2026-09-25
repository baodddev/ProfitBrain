import type { ReactNode } from 'react';
import { Spinner } from './Spinner';

export function FullPageSpinner({ label }: { label: string }) {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center gap-3 text-slate-600">
      <Spinner className="size-5" />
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
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md rounded-xl bg-white p-8 text-center shadow-sm">
        <h1 className="text-lg font-semibold">{title}</h1>
        {description && <div className="mt-2 text-sm text-slate-600">{description}</div>}
        {action && <div className="mt-6">{action}</div>}
      </div>
    </div>
  );
}
