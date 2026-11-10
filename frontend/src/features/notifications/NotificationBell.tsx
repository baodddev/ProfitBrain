import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { useMarkAllRead, useMarkRead, useNotifications, useRecentNotifications } from './api';

/** Chuông thông báo chưa đọc (poll 30 giây); hỗ trợ xem cả 50 thông báo gần nhất; bấm một thông báo thì đánh dấu đã đọc và mở trang liên quan. */
export function NotificationBell({ className }: { className?: string }) {
  const notifications = useNotifications();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'unread' | 'recent'>('unread');
  const recent = useRecentNotifications(open && tab === 'recent');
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

  const unreadItems = notifications.data?.items ?? [];
  const recentItems = recent.data?.items ?? [];
  const items = tab === 'unread' ? unreadItems : recentItems;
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
            className="bg-danger absolute -top-0.5 -right-0.5 min-w-4 rounded-full px-1 text-center text-[11px] leading-4 font-medium text-white"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Thông báo"
          className="border-rule bg-paper-2 shadow-overlay rounded-panel absolute top-10 right-0 z-40 w-80 max-w-[calc(100vw-2rem)] overflow-hidden border md:right-auto md:left-0"
        >
          <div className="border-rule/70 flex items-center justify-between border-b px-3.5 py-2.5">
            <p className="text-ink text-sm font-semibold">Thông báo</p>
            {unreadItems.length > 0 && (
              <button
                type="button"
                className="text-accent text-label font-medium hover:underline"
                onClick={() => markAll.mutate()}
              >
                Đánh dấu đã đọc hết
              </button>
            )}
          </div>
          <div className="border-rule/50 bg-paper-3/40 flex gap-1 border-b px-3 py-1.5">
            <button
              type="button"
              aria-pressed={tab === 'unread'}
              onClick={() => setTab('unread')}
              className={cn(
                'rounded-tag text-label px-2.5 py-1 font-medium transition-colors duration-150',
                tab === 'unread' ? 'bg-paper-2 text-ink shadow-lift' : 'text-muted hover:text-ink-2',
              )}
            >
              Chưa đọc{unread > 0 ? ` (${unread})` : ''}
            </button>
            <button
              type="button"
              aria-pressed={tab === 'recent'}
              onClick={() => setTab('recent')}
              className={cn(
                'rounded-tag text-label px-2.5 py-1 font-medium transition-colors duration-150',
                tab === 'recent' ? 'bg-paper-2 text-ink shadow-lift' : 'text-muted hover:text-ink-2',
              )}
            >
              Gần đây
            </button>
          </div>
          {tab === 'recent' && recent.isPending ? (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          ) : items.length === 0 ? (
            <p className="text-muted px-3 py-6 text-center text-sm">
              {tab === 'unread' ? 'Không có thông báo mới' : 'Chưa có thông báo nào'}
            </p>
          ) : (
            <ul className="max-h-96 overflow-y-auto px-1 pb-2">
              {items.map((n) => {
                const isUnread = !n.readAt;
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      className="hover:bg-paper-3 rounded-control flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors duration-150"
                      onClick={() => {
                        if (isUnread) markRead.mutate(n.id);
                        setOpen(false);
                        if (n.link) void navigate(n.link);
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn('block text-sm', isUnread ? 'text-ink font-medium' : 'text-ink-2')}
                        >
                          {n.title}
                        </span>
                        <span className="text-ink-2 block text-sm">{n.body}</span>
                        <span className="text-muted text-label block">{formatDateTime(n.createdAt)}</span>
                      </span>
                      {isUnread && (
                        <span aria-hidden className="bg-accent mt-1.5 size-2 shrink-0 rounded-full" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
