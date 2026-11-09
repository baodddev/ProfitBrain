import { Building2, KeyRound, LogOut, Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { useAuth } from '@/auth/authContext';
import { Button } from '@/components/ui/Button';
import { FullPageMessage, FullPageSpinner } from '@/components/ui/FullPage';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Wordmark } from '@/components/ui/Wordmark';
import { useMe } from '@/features/me/api';
import { initialsOf } from '@/features/me/permissionGroups';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { cn } from '@/lib/cn';
import { visibleNav } from './nav';

/** Mục đang chọn: tô nền nổi bật, viền chỉ báo cobalt bên trái và biểu tượng cobalt. */
const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'relative flex items-center gap-3 rounded-control px-3 py-2 text-sm whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-focus',
    isActive
      ? 'bg-paper-3 font-medium text-ink shadow-lift before:bg-accent before:absolute before:inset-y-1.5 before:left-0 before:w-1 before:rounded-full [&_svg]:text-accent'
      : 'text-ink-2 hover:bg-paper-3/70 hover:text-ink',
  );

export function AppShell() {
  const me = useMe();
  const { signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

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
  const workspaceNav = nav.filter((item) => item.group !== 'admin');
  const adminNav = nav.filter((item) => item.group === 'admin');
  const closeMenu = () => setMenuOpen(false);
  const handleSignOut = () => signOut().catch(() => toast.error('Không đăng xuất được. Vui lòng thử lại.'));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[16.5rem_minmax(0,1fr)]">
      <a
        href="#main-content"
        className="bg-accent text-accent-ink rounded-control sr-only fixed top-3 left-3 z-50 px-4 py-2 text-sm font-medium focus:not-sr-only focus:outline-none"
      >
        Chuyển tới nội dung chính
      </a>

      {/* Thanh trên cùng chỉ có ở mobile */}
      <div className="theme-graphite border-rule/80 bg-paper-2 text-ink-2 sticky top-0 z-30 flex h-14 items-center justify-between border-b px-4 md:hidden">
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

      {menuOpen && (
        <div
          aria-hidden
          className="bg-scrim animate-fade-in fixed inset-0 top-14 z-30 md:hidden"
          onClick={closeMenu}
        />
      )}

      <aside
        className={cn(
          'theme-graphite border-rule/80 bg-paper-2 text-ink-2 flex-col border-r md:sticky md:top-0 md:z-auto md:flex md:h-dvh md:w-auto md:shadow-none',
          menuOpen ? 'shadow-overlay fixed top-14 bottom-0 left-0 z-40 flex w-64 overflow-y-auto' : 'hidden',
        )}
      >
        <div className="border-rule/60 hidden h-14 items-center justify-between border-b pr-3 pl-5 md:flex">
          <Wordmark />
          <div className="flex items-center gap-1">
            <NotificationBell />
            <ThemeToggle />
          </div>
        </div>

        <div className="border-rule/80 bg-paper-3/80 rounded-panel mx-3 mt-3 flex items-center gap-3 border px-3 py-2.5">
          <div
            aria-hidden
            className="bg-accent-wash border-accent/25 text-accent rounded-control flex size-8 shrink-0 items-center justify-center border"
          >
            <Building2 className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-ink truncate text-sm font-semibold">{me.data.tenant.name}</p>
            <p className="text-muted text-xs font-medium">Gói {me.data.tenant.plan}</p>
          </div>
        </div>

        {nav.length > 0 && (
          <nav aria-label="Điều hướng chính" className="flex-1 overflow-y-auto px-3 pt-5">
            {workspaceNav.length > 0 && (
              <div>
                <p
                  aria-hidden
                  className="text-muted mb-1.5 px-3 text-[11px] font-semibold tracking-wider uppercase"
                >
                  Phân tích & Dữ liệu
                </p>
                <div className="flex flex-col gap-0.5">
                  {workspaceNav.map((item) => (
                    <NavLink key={item.to} to={item.to} onClick={closeMenu} className={navLinkClass}>
                      <item.icon aria-hidden className="size-4 shrink-0" />
                      {item.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            )}
            {adminNav.length > 0 && (
              <div className={cn(workspaceNav.length > 0 && 'mt-5')}>
                <p
                  aria-hidden
                  className="text-muted mb-1.5 px-3 text-[11px] font-semibold tracking-wider uppercase"
                >
                  Quản trị tổ chức
                </p>
                <div className="flex flex-col gap-0.5">
                  {adminNav.map((item) => (
                    <NavLink key={item.to} to={item.to} onClick={closeMenu} className={navLinkClass}>
                      <item.icon aria-hidden className="size-4 shrink-0" />
                      {item.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            )}
          </nav>
        )}

        <div className="border-rule/60 mt-6 border-t px-3 py-3.5 md:mt-auto">
          <div className="flex flex-col gap-0.5">
            <NavLink to="/me/profile" onClick={closeMenu} className={navLinkClass}>
              <span
                aria-hidden
                className="rounded-tag bg-accent-wash text-accent-strong font-display grid size-6 shrink-0 place-items-center text-xs font-semibold"
              >
                {initialsOf(me.data.fullName)}
              </span>
              <span className="truncate">{me.data.fullName}</span>
            </NavLink>
            <NavLink to="/me/sessions" onClick={closeMenu} className={navLinkClass}>
              <KeyRound aria-hidden className="size-4 shrink-0" />
              Phiên đăng nhập
            </NavLink>
          </div>
          <p className="text-muted text-label mt-1.5 truncate px-3">{me.data.email}</p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2 w-full justify-start px-3"
            onClick={() => void handleSignOut()}
          >
            <LogOut aria-hidden className="size-4" />
            Đăng xuất
          </Button>
        </div>
      </aside>

      <main
        id="main-content"
        tabIndex={-1}
        className="min-w-0 px-4 py-8 focus:outline-none sm:px-6 md:px-10 md:py-10"
      >
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
