import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';

interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
}

type DescribableProps = { 'aria-describedby'?: string; 'aria-invalid'?: boolean };

export function Field({ label, htmlFor, error, hint, required, children }: FieldProps) {
  const errorId = `${htmlFor}-error`;
  const hintId = `${htmlFor}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  // Gắn mô tả lên ô nhập để trình đọc màn hình đọc kèm lỗi/gợi ý khi focus.
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<DescribableProps>, {
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
      })
    : children;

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
      {control}
      {error ? (
        <p id={errorId} role="alert" className="text-danger text-[13px]">
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="text-muted text-label">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
