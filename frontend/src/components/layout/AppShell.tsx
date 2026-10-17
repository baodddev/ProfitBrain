import { LogOut, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { useAuth } from '@/auth/authContext';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { FullPageMessage, FullPageSpinner } from '@/components/ui/FullPage';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Wordmark } from '@/components/ui/Wordmark';
import { useMe } from '@/features/me/api';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { cn } from '@/lib/cn';
import { visibleNav } from './nav';

/** Mục đang chọn: vạch cobalt bên trái, không tô nền. */
const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'relative flex items-center gap-3 rounded-control px-3 py-2 text-sm whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-focus',
    'before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent before:opacity-0',
    isActive ? 'font-medium text-ink before:opacity-100' : 'text-ink-2 hover:bg-paper-3 hover:text-ink',
  );

function SectionLabel({ children }: { children: string }) {
  return <p className="text-label text-muted px-3 pb-1.5 font-mono uppercase">{children}</p>;
}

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
    <div className="min-h-screen md:grid md:grid-cols-[16rem_minmax(0,1fr)]">
      {/* Thanh trên cùng chỉ có ở mobile */}
      <div className="theme-graphite border-rule bg-paper-2 text-ink-2 sticky top-0 z-30 flex h-14 items-center justify-between border-b px-4 md:hidden">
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
          'theme-graphite border-rule bg-paper-2 text-ink-2 flex-col border-b md:sticky md:top-0 md:flex md:h-screen md:border-r md:border-b-0',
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

        <div className="border-rule mx-3 mt-3 border-b px-3 pb-4 md:mt-1">
          <p className="text-label text-muted font-mono uppercase">Tổ chức</p>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-ink truncate text-sm font-medium">{me.data.tenant.name}</span>
            <Badge tone="info">{me.data.tenant.plan}</Badge>
          </div>
        </div>

        {nav.length > 0 && (
          <nav aria-label="Điều hướng chính" className="px-3 pt-5">
            <SectionLabel>Không gian làm việc</SectionLabel>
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

        <div className="border-rule mt-6 border-t px-3 py-4 md:mt-auto">
          <SectionLabel>Tài khoản</SectionLabel>
          <div className="flex flex-col gap-0.5">
            <NavLink to="/me/profile" onClick={closeMenu} className={navLinkClass}>
              <span className="truncate">{me.data.fullName}</span>
            </NavLink>
            <NavLink to="/me/sessions" onClick={closeMenu} className={navLinkClass}>
              Phiên đăng nhập
            </NavLink>
          </div>
          <p className="text-muted mt-2 truncate px-3 font-mono text-xs">{me.data.email}</p>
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
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
