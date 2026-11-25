import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

interface TableProps extends ComponentProps<'table'> {
  /** Bật cuộn dọc giới hạn chiều cao kèm tiêu đề cột dính (sticky) cho các bảng dài như xem trước 100 dòng hoặc bảng lỗi. */
  stickyHeader?: boolean;
  /** Class giới hạn chiều cao khung cuộn khi `stickyHeader` bật (mặc định `max-h-[32rem]`). */
  maxHeightClassName?: string;
  scrollLabel?: string;
  stickyFirstColumn?: boolean;
}

export const Table = ({
  className,
  stickyHeader = false,
  maxHeightClassName = 'max-h-[32rem]',
  scrollLabel,
  stickyFirstColumn = false,
  ...p
}: TableProps) => (
  <div
    tabIndex={0}
    role={scrollLabel ? 'region' : undefined}
    aria-label={scrollLabel}
    className={cn(
      'rounded-panel border-rule bg-paper-2 focus-visible:outline-focus overflow-x-auto border focus-visible:outline-2',
      stickyHeader &&
        cn(
          '[&_thead_th]:bg-paper-3 overflow-y-auto [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10',
          maxHeightClassName,
        ),
      stickyFirstColumn &&
        '[&_tr>:first-child]:border-rule [&_thead_tr>:first-child]:bg-paper-3 [&_tbody_tr>:first-child]:bg-paper-2 [&_tbody_tr>:first-child]:z-1 [&_thead_tr>:first-child]:z-20 [&_tr>:first-child]:sticky [&_tr>:first-child]:start-0 [&_tr>:first-child]:border-e',
    )}
  >
    <table className={cn('min-w-full text-sm', className)} {...p} />
  </div>
);
export const THead = (p: ComponentProps<'thead'>) => <thead className="bg-paper-3/80" {...p} />;
export const TBody = (p: ComponentProps<'tbody'>) => <tbody className="divide-rule divide-y" {...p} />;
export const Tr = ({ className, ...p }: ComponentProps<'tr'>) => (
  <tr className={cn('hover:bg-paper-3/35 transition-colors duration-150', className)} {...p} />
);
export const Th = ({ className, ...p }: ComponentProps<'th'>) => (
  <th
    scope="col"
    className={cn(
      'text-ink-2 text-caption border-rule border-b px-4 py-3 text-left font-bold whitespace-nowrap',
      className,
    )}
    {...p}
  />
);
export const Td = ({ className, ...p }: ComponentProps<'td'>) => (
  <td className={cn('text-ink-2 px-4 py-3.5 align-top leading-relaxed', className)} {...p} />
);
