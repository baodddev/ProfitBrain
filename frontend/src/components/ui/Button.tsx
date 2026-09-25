import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';

const variants = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-strong',
  secondary: 'border border-rule-2 bg-paper-2 text-ink hover:border-muted/50 hover:bg-paper-3',
  danger: 'bg-danger text-accent-ink hover:bg-danger-strong',
  ghost: 'text-ink-2 hover:bg-paper-3 hover:text-ink',
} as const;
const sizes = { sm: 'h-8 px-3 text-[13px]', md: 'h-10 px-4 text-sm' } as const;

type ButtonProps = ComponentProps<'button'> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  type = 'button',
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'rounded-control focus-visible:outline-focus inline-flex shrink-0 items-center justify-center gap-2 font-medium whitespace-nowrap transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0',
        variants[variant],
        sizes[size],
        // Đang tải: giữ gần nguyên màu để không trông như bị khóa
        loading && 'disabled:cursor-progress disabled:opacity-80',
        className,
      )}
      {...props}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}
