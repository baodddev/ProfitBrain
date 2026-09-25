import type { ReactNode } from 'react';
import type { Permission } from '@/auth/permissions';
import { useHasPermission } from './api';

/** Chỉ ẩn/hiện UI; backend vẫn là nơi kiểm tra quyền thật. */
export function Can({
  permission,
  children,
  fallback = null,
}: {
  permission: Permission;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return useHasPermission(permission) ? children : fallback;
}
