import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** Bảng thật giữ đường kẻ giữa các dòng; khung ngoài là bậc nền, không viền. */
export const Table = ({ className, ...p }: ComponentProps<'table'>) => (
  <div className="rounded-panel bg-paper-2 overflow-x-auto">
    <table className={cn('min-w-full text-sm', className)} {...p} />
  </div>
);
export const THead = (p: ComponentProps<'thead'>) => <thead {...p} />;
export const TBody = (p: ComponentProps<'tbody'>) => <tbody className="divide-rule divide-y" {...p} />;
export const Tr = ({ className, ...p }: ComponentProps<'tr'>) => (
  <tr className={cn('hover:bg-paper transition-colors duration-150', className)} {...p} />
);
export const Th = ({ className, ...p }: ComponentProps<'th'>) => (
  <th
    scope="col"
    className={cn(
      'text-label text-muted border-rule-2 border-b px-4 py-2.5 text-left font-medium whitespace-nowrap', // taste-skill-ignore: bảng thật
      className,
    )}
    {...p}
  />
);
export const Td = ({ className, ...p }: ComponentProps<'td'>) => (
  <td className={cn('text-ink-2 px-4 py-3 align-top', className)} {...p} />
);
