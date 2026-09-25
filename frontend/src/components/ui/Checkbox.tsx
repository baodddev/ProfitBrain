import { useId, type ComponentProps, type ReactNode } from 'react';

export function Checkbox({
  label,
  id,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & { label: ReactNode }) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  return (
    <label
      htmlFor={inputId}
      className="text-ink-2 has-disabled:text-muted flex cursor-pointer items-start gap-2 text-sm has-disabled:cursor-not-allowed"
    >
      <input
        id={inputId}
        type="checkbox"
        className="accent-accent focus-visible:outline-focus mt-0.5 size-4 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2"
        {...props}
      />
      <span>{label}</span>
    </label>
  );
}
