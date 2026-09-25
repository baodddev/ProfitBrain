import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const Table = ({ className, ...p }: ComponentProps<'table'>) => (
  <div className="rounded-panel border-rule bg-paper-2 overflow-x-auto border">
    <table className={cn('divide-rule min-w-full divide-y text-sm', className)} {...p} />
  </div>
);
export const THead = (p: ComponentProps<'thead'>) => <thead className="bg-paper" {...p} />;
export const TBody = (p: ComponentProps<'tbody'>) => <tbody className="divide-rule divide-y" {...p} />;
export const Tr = ({ className, ...p }: ComponentProps<'tr'>) => (
  <tr className={cn('hover:bg-paper transition-colors duration-150', className)} {...p} />
);
export const Th = ({ className, ...p }: ComponentProps<'th'>) => (
  <th
    scope="col"
    className={cn(
      'text-label text-muted px-4 py-2.5 text-left font-mono font-medium whitespace-nowrap uppercase',
      className,
    )}
    {...p}
  />
);
export const Td = ({ className, ...p }: ComponentProps<'td'>) => (
  <td className={cn('text-ink-2 px-4 py-3 align-top', className)} {...p} />
);
