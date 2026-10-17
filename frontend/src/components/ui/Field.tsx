import type { ReactNode } from 'react';

interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
}

export function Field({ label, htmlFor, error, hint, required, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex h-5 items-baseline gap-0.5 leading-5">
        <label htmlFor={htmlFor} className="text-ink block text-sm font-medium">
          {label}
        </label>
        {required && (
          <span aria-hidden className="text-danger">
            *
          </span>
        )}
      </div>
      {children}
      {error ? (
        <p role="alert" className="text-danger text-[13px]">
          {error}
        </p>
      ) : (
        hint && <p className="text-muted text-label">{hint}</p>
      )}
    </div>
  );
}
