import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const tones = {
  neutral: 'bg-paper-3 text-ink-2',
  success: 'bg-success-wash text-success',
  warning: 'bg-warning-wash text-warning',
  danger: 'bg-danger-wash text-danger',
  info: 'bg-accent-wash text-accent-strong',
} as const;

export type BadgeTone = keyof typeof tones;

/** Nhãn trạng thái: nền nhạt theo trạng thái, chữ thường. */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'rounded-tag text-label inline-flex h-6 items-center px-2 font-medium whitespace-nowrap',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
