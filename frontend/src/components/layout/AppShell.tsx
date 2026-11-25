import { Building2, ChevronRight, KeyRound, LogOut, Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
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

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex min-h-10 items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-focus',
    isActive
      ? 'bg-accent-wash text-accent-strong font-semibold shadow-[inset_3px_0_var(--color-accent)] [&_svg]:text-accent-strong'
      : 'text-ink-2 hover:bg-paper-3/70 hover:text-ink',
  );

export function AppShell() {
  const me = useMe();
  const { signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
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
  const activeSection = nav.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));
  const accountSection = pathname.startsWith('/me/');
  const areaLabel = accountSection
    ? 'Tài khoản'
    : activeSection?.group === 'admin'
      ? 'Quản trị'
      : 'Không gian làm việc';
  const parentSection =
    activeSection?.breadcrumbOnDetail && pathname.startsWith(`${activeSection.to}/`) ? activeSection : null;
  const closeMenu = () => setMenuOpen(false);
  const handleSignOut = () => signOut().catch(() => toast.error('Không đăng xuất được. Vui lòng thử lại.'));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:grid-rows-[3.5rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#main-content"
        className="bg-accent text-accent-ink rounded-control sr-only fixed top-3 left-3 z-50 px-4 py-2 text-sm font-medium focus:not-sr-only focus:outline-none"
      >
        Chuyển tới nội dung chính
      </a>

      <header className="border-rule bg-paper-2 sticky top-0 z-30 flex h-14 min-w-0 items-center justify-between gap-3 border-b px-4 md:col-start-2 md:row-start-1 md:px-7 lg:px-9">
        <div className="flex min-w-0 items-center gap-3">
          <button
            ref={menuButton}
            type="button"
            className="rounded-control text-ink-2 hover:bg-paper-3 focus-visible:outline-focus -ml-1 grid size-10 shrink-0 place-items-center focus-visible:outline-2 md:hidden"
            aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
            aria-expanded={menuOpen}
            aria-controls="workspace-sidebar"
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <Wordmark className="md:hidden" />
          {parentSection ? (
            <nav
              aria-label="Vị trí hiện tại"
              className="text-muted hidden items-center gap-2 text-sm md:flex"
            >
              <span>{areaLabel}</span>
              <ChevronRight aria-hidden className="size-3.5 shrink-0" />
              <Link
                to={parentSection.to}
                className="text-ink hover:text-accent-strong font-medium hover:underline"
              >
                {parentSection.label}
              </Link>
            </nav>
          ) : (
            <span className="text-muted hidden text-sm font-medium md:inline">{areaLabel}</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <ThemeToggle />
          <NotificationBell />
        </div>
      </header>

      {menuOpen && (
        <div
          aria-hidden
          className="bg-scrim animate-fade-in fixed inset-0 top-14 z-30 md:hidden"
          onClick={closeMenu}
        />
      )}

      <aside
        id="workspace-sidebar"
        className={cn(
          'workspace-sidebar bg-sidebar border-rule text-ink-2 flex-col border-r md:sticky md:top-0 md:col-start-1 md:row-span-2 md:row-start-1 md:flex md:h-dvh md:shadow-none',
          menuOpen
            ? 'shadow-overlay fixed top-14 bottom-0 left-0 z-40 flex w-[min(17rem,calc(100vw-3rem))] overflow-y-auto'
            : 'hidden',
        )}
      >
        <div className="hidden h-14 shrink-0 items-center px-5 md:flex">
          <Wordmark className="text-xl" />
        </div>

        <div className="border-rule bg-paper-2 rounded-panel mx-3 mt-3 flex shrink-0 items-center gap-2.5 border p-2.5 md:mt-2">
          <div
            aria-hidden
            className="bg-accent-wash border-accent/25 text-accent rounded-control flex size-8 shrink-0 items-center justify-center border"
          >
            <Building2 className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-ink truncate text-sm font-semibold" title={me.data.tenant.name}>
              {me.data.tenant.name}
            </p>
            <p className="text-muted text-xs font-medium">Gói {me.data.tenant.plan}</p>
          </div>
        </div>

        {nav.length > 0 && (
          <nav aria-label="Điều hướng chính" className="flex-1 overflow-y-auto px-3 py-6">
            {workspaceNav.length > 0 && (
              <div>
                <p aria-hidden className="text-muted mb-2 px-3 text-xs font-semibold">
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
                <p aria-hidden className="text-muted mb-2 px-3 text-xs font-semibold">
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

        <div className="border-rule mt-auto shrink-0 border-t px-3 py-3">
          <div className="flex flex-col gap-0.5">
            <NavLink to="/me/profile" onClick={closeMenu} className={navLinkClass}>
              <span
                aria-hidden
                className="bg-accent-wash text-accent-strong font-display grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold"
              >
                {initialsOf(me.data.fullName)}
              </span>
              <span className="min-w-0">
                <span className="block truncate">{me.data.fullName}</span>
                <span className="text-muted block truncate text-xs" aria-hidden>
                  {me.data.email}
                </span>
              </span>
            </NavLink>
            <NavLink to="/me/sessions" onClick={closeMenu} className={navLinkClass}>
              <KeyRound aria-hidden className="size-4 shrink-0" />
              Phiên đăng nhập
            </NavLink>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-10 w-full justify-start px-3"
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
        className="min-w-0 px-4 pt-5 pb-10 focus:outline-none sm:px-6 md:col-start-2 md:row-start-2 md:px-7 md:pt-6 lg:px-9"
      >
        <div className="mx-auto max-w-[90rem]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
