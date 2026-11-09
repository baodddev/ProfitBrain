import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

interface TableProps extends ComponentProps<'table'> {
  /** Bật cuộn dọc giới hạn chiều cao kèm tiêu đề cột dính (sticky) cho các bảng dài như xem trước 100 dòng hoặc bảng lỗi. */
  stickyHeader?: boolean;
  /** Class giới hạn chiều cao khung cuộn khi `stickyHeader` bật (mặc định `max-h-[32rem]`). */
  maxHeightClassName?: string;
}

/** Bảng thật giữ đường kẻ giữa các dòng; khung ngoài là bậc nền, không viền. */
export const Table = ({
  className,
  stickyHeader = false,
  maxHeightClassName = 'max-h-[32rem]',
  ...p
}: TableProps) => (
  <div
    className={cn(
      'rounded-panel bg-paper-2 overflow-x-auto',
      stickyHeader &&
        cn(
          '[&_thead_th]:bg-paper-2 overflow-y-auto [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10',
          maxHeightClassName,
        ),
    )}
  >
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
