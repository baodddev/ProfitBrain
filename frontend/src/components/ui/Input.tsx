import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const inputClass =
  'block h-10 w-full rounded-control border border-rule-2 bg-paper-2 px-3 text-sm text-ink transition-[border-color,box-shadow] duration-150 ease-out placeholder:text-muted hover:border-muted/50 focus:border-accent focus:ring-3 focus:ring-accent/15 focus:outline-none aria-invalid:border-danger aria-invalid:focus:ring-danger/15 disabled:cursor-not-allowed disabled:bg-paper-3 disabled:text-muted disabled:hover:border-rule-2';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(inputClass, className)} {...props} />;
}
