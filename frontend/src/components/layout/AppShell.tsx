import { LogOut, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { useAuth } from '@/auth/authContext';
import { Button } from '@/components/ui/Button';
import { FullPageMessage, FullPageSpinner } from '@/components/ui/FullPage';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Wordmark } from '@/components/ui/Wordmark';
import { useMe } from '@/features/me/api';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { cn } from '@/lib/cn';
import { visibleNav } from './nav';

/** Mục đang chọn: tô một bậc nền sáng hơn, biểu tượng cobalt. */
const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center gap-3 rounded-control px-3 py-2.5 text-[15px] whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-focus',
    isActive
      ? 'bg-paper-3 font-medium text-ink [&_svg]:text-accent'
      : 'text-ink-2 hover:bg-paper-3 hover:text-ink',
  );

export function AppShell() {
  const me = useMe();
  const { signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  if (me.isPending) return <FullPageSpinner label="Đang tải thông tin tài khoản…" />;
  if (me.isError)
    return (
      <FullPageMessage
        title="Không tải được thông tin tài khoản"
        description={errorMessage(me.error)}
        action={<Button onClick={() => void me.refetch()}>Thử lại</Button>}
      />
    );

  const nav = visibleNav(me.data.permissions);
  const closeMenu = () => setMenuOpen(false);
  const handleSignOut = () => signOut().catch(() => toast.error('Không đăng xuất được. Vui lòng thử lại.'));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[16rem_minmax(0,1fr)]">
      {/* Thanh trên cùng chỉ có ở mobile */}
      <div className="theme-graphite bg-paper-2 text-ink-2 sticky top-0 z-30 flex h-14 items-center justify-between px-4 md:hidden">
        <Wordmark />
        <div className="-mr-2 flex items-center gap-1">
          <NotificationBell />
          <ThemeToggle />
          <button
            type="button"
            className="rounded-control text-ink-2 hover:bg-paper-3 focus-visible:outline-focus p-2 focus-visible:outline-2"
            aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      <aside
        className={cn(
          'theme-graphite bg-paper-2 text-ink-2 flex-col md:sticky md:top-0 md:flex md:h-dvh',
          menuOpen ? 'flex' : 'hidden',
        )}
      >
        <div className="hidden h-14 items-center justify-between pr-3 pl-5 md:flex">
          <Wordmark />
          <div className="flex items-center gap-1">
            <NotificationBell />
            <ThemeToggle />
          </div>
        </div>

        <div className="bg-paper-3 rounded-control mx-3 mt-3 px-3 py-3 md:mt-2">
          <p className="text-ink truncate text-sm font-medium">{me.data.tenant.name}</p>
          <p className="text-muted text-label">Gói {me.data.tenant.plan}</p>
        </div>

        {nav.length > 0 && (
          <nav aria-label="Điều hướng chính" className="px-3 pt-6">
            <div className="flex flex-col gap-0.5">
              {nav.map((item) => (
                <NavLink key={item.to} to={item.to} onClick={closeMenu} className={navLinkClass}>
                  <item.icon aria-hidden className="size-4 shrink-0" />
                  {item.label}
                </NavLink>
              ))}
            </div>
          </nav>
        )}

        <div className="mt-8 px-3 py-4 md:mt-auto">
          <div className="flex flex-col gap-0.5">
            <NavLink to="/me/profile" onClick={closeMenu} className={navLinkClass}>
              <span className="truncate">{me.data.fullName}</span>
            </NavLink>
            <NavLink to="/me/sessions" onClick={closeMenu} className={navLinkClass}>
              Phiên đăng nhập
            </NavLink>
          </div>
          <p className="text-muted text-label mt-2 truncate px-3">{me.data.email}</p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-3 w-full justify-start px-3"
            onClick={() => void handleSignOut()}
          >
            <LogOut aria-hidden className="size-4" />
            Đăng xuất
          </Button>
        </div>
      </aside>

      <main className="min-w-0 px-4 py-8 sm:px-6 md:px-10 md:py-12">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
