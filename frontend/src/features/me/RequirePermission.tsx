import { ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Permission } from '@/auth/permissions';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';
import { useMe } from './api';

export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { data, isPending } = useMe();
  if (isPending) return <Spinner />;
  if (!data?.permissions.includes(permission))
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Bạn không có quyền truy cập trang này"
        description="Liên hệ Admin của tổ chức nếu bạn cần quyền này."
      />
    );
  return children;
}
