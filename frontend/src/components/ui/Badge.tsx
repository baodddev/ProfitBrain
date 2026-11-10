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

/** Nhãn trạng thái chuẩn Cobalt v3: nền nhạt theo trạng thái, viền mảnh định hình, chữ thường. */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'rounded-tag text-label inline-flex h-6 items-center border px-2 font-medium whitespace-nowrap',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
