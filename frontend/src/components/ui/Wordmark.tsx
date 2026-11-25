import { ChartNoAxesColumnIncreasing } from 'lucide-react';
import { cn } from '@/lib/cn';

export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'font-display text-ink inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight',
        className,
      )}
    >
      <span
        aria-hidden
        className="bg-accent text-accent-ink rounded-control grid size-8 shrink-0 place-items-center"
      >
        <ChartNoAxesColumnIncreasing className="size-5" strokeWidth={2.6} />
      </span>
      ProfitBrain
    </span>
  );
}
