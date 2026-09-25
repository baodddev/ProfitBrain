import { cn } from '@/lib/cn';

/** Logo chữ ProfitBrain: một vạch cobalt và tên viết bằng Space Grotesk. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'font-display text-ink inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight',
        className,
      )}
    >
      <span aria-hidden className="bg-accent rounded-tag h-3.5 w-1.5" />
      ProfitBrain
    </span>
  );
}
