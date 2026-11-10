import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const tones = {
  neutral: 'border-rule bg-paper-3 text-ink-2',
  success: 'border-success/25 bg-success-wash text-success',
  warning: 'border-warning/25 bg-warning-wash text-warning',
  danger: 'border-danger/25 bg-danger-wash text-danger',
  info: 'border-accent/25 bg-accent-wash text-accent-strong',
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'rounded-tag text-caption inline-flex min-h-6 items-center border px-2 py-0.5 font-semibold whitespace-nowrap',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
