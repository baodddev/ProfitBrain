import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const Table = ({ className, ...p }: ComponentProps<'table'>) => (
  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
    <table className={cn('min-w-full divide-y divide-slate-200 text-sm', className)} {...p} />
  </div>
);
export const THead = (p: ComponentProps<'thead'>) => <thead className="bg-slate-50" {...p} />;
export const TBody = (p: ComponentProps<'tbody'>) => <tbody className="divide-y divide-slate-100" {...p} />;
export const Tr = ({ className, ...p }: ComponentProps<'tr'>) => (
  <tr className={cn('hover:bg-slate-50/60', className)} {...p} />
);
export const Th = ({ className, ...p }: ComponentProps<'th'>) => (
  <th
    scope="col"
    className={cn('px-4 py-3 text-left font-medium whitespace-nowrap text-slate-600', className)}
    {...p}
  />
);
export const Td = ({ className, ...p }: ComponentProps<'td'>) => (
  <td className={cn('px-4 py-3 align-top text-slate-700', className)} {...p} />
);
