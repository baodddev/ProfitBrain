import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { Role } from './types';

export const roleKeys = {
  all: ['roles'] as const,
  detail: (id: string) => ['roles', id] as const,
  permissions: ['permissions'] as const,
};

export const listRoles = (signal?: AbortSignal) => apiFetch<Role[]>('/roles', { signal });

/** `enabled = false` khi dialog chưa mở, để mỗi dòng trong bảng thành viên không gọi /roles. */
export function useRoles(enabled = true) {
  return useQuery({
    queryKey: roleKeys.all,
    queryFn: ({ signal }) => listRoles(signal),
    staleTime: 60_000,
    enabled,
  });
}
