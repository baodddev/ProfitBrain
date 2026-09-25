import { useId, type ComponentProps, type ReactNode } from 'react';

export function Checkbox({
  label,
  id,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & { label: ReactNode }) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  return (
    <label htmlFor={inputId} className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
      <input
        id={inputId}
        type="checkbox"
        className="accent-brand-600 mt-0.5 size-4 rounded border-slate-300"
        {...props}
      />
      <span>{label}</span>
    </label>
  );
}
