import { cn } from '@/lib/cn';

/** Khối giữ chỗ theo bậc nền paper-3 của Cobalt v2 để tránh nhảy bố cục khi đang tải. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('rounded-control bg-paper-3 animate-pulse', className)} />;
}

/** Khung giữ chỗ cho bảng danh sách đang tải lần đầu. */
export function TableSkeleton({
  rows = 5,
  columns = 4,
  label = 'Đang tải dữ liệu…',
}: {
  rows?: number;
  columns?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className="rounded-panel bg-paper-2 space-y-3 p-5">
      <div
        className="border-rule-2 grid gap-4 border-b pb-3"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: columns }, (_, i) => (
          <Skeleton key={i} className="h-4 w-24 max-w-full" />
        ))}
      </div>
      <div className="divide-rule divide-y">
        {Array.from({ length: rows }, (_, r) => (
          <div
            key={r}
            className="grid gap-4 py-3"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }, (_, c) => (
              <Skeleton key={c} className={cn('h-4', c === 0 ? 'w-40 max-w-full' : 'w-20 max-w-full')} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Khung giữ chỗ cho 7 thẻ KPI trên trang Tổng quan (1 thẻ dẫn đầu rộng gấp đôi + 6 thẻ). */
export function KpiCardsSkeleton({ label = 'Đang tải chỉ số KPI…' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 7 }, (_, i) => (
        <div
          key={i}
          className={cn(
            'rounded-panel bg-paper-2 flex flex-col justify-between px-5 py-5',
            i === 0 && 'sm:col-span-2',
          )}
        >
          <Skeleton className={cn(i === 0 ? 'h-11 w-48' : 'h-8 w-32')} />
          <Skeleton className="mt-3 h-4 w-28" />
          <Skeleton className="mt-3 h-3.5 w-40" />
        </div>
      ))}
    </div>
  );
}
