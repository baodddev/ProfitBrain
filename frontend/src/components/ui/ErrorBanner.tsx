import { AlertCircle, RotateCw } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './Button';

interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

/** Khối thông báo lỗi chuẩn Cobalt v3 (nền danger-wash, viền mảnh danger/30) kèm nút Thử lại. */
export function ErrorBanner({ message, onRetry, retryLabel = 'Thử lại', className }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className={cn(
        'rounded-panel border-danger/30 bg-danger-wash text-danger shadow-lift flex flex-wrap items-center justify-between gap-3 border px-5 py-4 text-sm',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <AlertCircle aria-hidden className="size-4 shrink-0" />
        <span className="[overflow-wrap:anywhere]">{message}</span>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RotateCw aria-hidden className="size-3.5" />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
