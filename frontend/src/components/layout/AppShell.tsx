import { LogOut, Menu } from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { useAuth } from '@/auth/authContext';
import { Button } from '@/components/ui/Button';
import { FullPageMessage, FullPageSpinner } from '@/components/ui/FullPage';
import { useMe } from '@/features/me/api';
import { cn } from '@/lib/cn';
import { visibleNav } from './nav';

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
  const handleSignOut = () => signOut().catch(() => toast.error('Không đăng xuất được. Vui lòng thử lại.'));

  return (
    <div className="min-h-screen md:flex">
      <aside
        className={cn(
          'border-slate-200 bg-white md:block md:w-60 md:shrink-0 md:border-r',
          menuOpen ? 'block border-b' : 'hidden',
        )}
      >
        <div className="text-brand-700 hidden h-14 items-center px-5 font-semibold md:flex">ProfitBrain</div>
        <nav aria-label="Điều hướng chính" className="flex flex-col gap-1 p-3">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium',
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100',
                )
              }
            >
              <item.icon aria-hidden className="size-4" />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 md:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 md:hidden"
              aria-label="Mở menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Menu className="size-5" />
            </button>
            <span className="text-sm text-slate-500">{me.data.tenant.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <NavLink
              to="/me/sessions"
              className="hover:text-brand-700 hidden text-sm text-slate-500 sm:inline"
            >
              Phiên đăng nhập
            </NavLink>
            <NavLink to="/me/profile" className="hover:text-brand-700 text-sm font-medium text-slate-700">
              {me.data.fullName}
            </NavLink>
            <Button variant="ghost" size="sm" onClick={() => void handleSignOut()}>
              <LogOut aria-hidden className="size-4" />
              Đăng xuất
            </Button>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
