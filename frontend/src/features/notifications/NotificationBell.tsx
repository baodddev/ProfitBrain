import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { useMarkAllRead, useMarkRead, useNotifications } from './api';

/** Chuông thông báo chưa đọc (poll 30 giây); bấm một thông báo thì đánh dấu đã đọc và mở trang liên quan. */
export function NotificationBell({ className }: { className?: string }) {
  const notifications = useNotifications();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const items = notifications.data?.items ?? [];
  const unread = notifications.data?.unreadCount ?? 0;

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        aria-label={unread > 0 ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        className="rounded-control text-ink-2 hover:bg-paper-3 hover:text-ink focus-visible:outline-focus relative grid size-8 shrink-0 place-items-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <Bell aria-hidden className="size-4" />
        {unread > 0 && (
          <span
            aria-hidden
            className="bg-danger absolute -top-0.5 -right-0.5 min-w-4 rounded-full px-1 text-center font-mono text-[10px] leading-4 text-white"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Thông báo"
          className="border-rule bg-paper-2 shadow-overlay rounded-panel absolute top-10 right-0 z-40 w-80 max-w-[calc(100vw-2rem)] border md:right-auto md:left-0"
        >
          <div className="border-rule flex items-center justify-between border-b px-3 py-2">
            <p className="text-ink text-sm font-semibold">Thông báo</p>
            {items.length > 0 && (
              <button
                type="button"
                className="text-accent text-xs hover:underline"
                onClick={() => markAll.mutate()}
              >
                Đánh dấu đã đọc hết
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="text-muted px-3 py-6 text-center text-sm">Không có thông báo mới</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {items.map((n) => (
                <li key={n.id} className="border-rule border-b last:border-b-0">
                  <button
                    type="button"
                    className="hover:bg-paper-3 w-full px-3 py-2 text-left"
                    onClick={() => {
                      markRead.mutate(n.id);
                      setOpen(false);
                      if (n.link) void navigate(n.link);
                    }}
                  >
                    <span className="text-ink block text-sm font-medium">{n.title}</span>
                    <span className="text-ink-2 block text-sm">{n.body}</span>
                    <span className="text-muted block font-mono text-xs">{formatDateTime(n.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
