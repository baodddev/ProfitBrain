import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const tones = {
  neutral: 'border-rule-2 bg-paper-3 text-ink-2',
  success: 'border-success/25 bg-success-wash text-success',
  warning: 'border-warning/30 bg-warning-wash text-warning',
  danger: 'border-danger/25 bg-danger-wash text-danger',
  info: 'border-accent/25 bg-accent-wash text-accent-strong',
} as const;

export type BadgeTone = keyof typeof tones;

/** Nhãn trạng thái kiểu bảng đồng hồ: chữ mono in hoa, bo góc nhỏ. */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'rounded-tag text-label inline-flex h-5 items-center border px-1.5 font-mono font-medium whitespace-nowrap uppercase',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
