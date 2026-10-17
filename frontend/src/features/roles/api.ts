import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { PermissionItem, Role } from './types';

export interface RoleInput {
  name: string;
  description: string | null;
  permissions: string[];
}

export const roleKeys = {
  all: ['roles'] as const,
  detail: (id: string) => ['roles', id] as const,
  permissions: ['permissions'] as const,
};

export const listRoles = (signal?: AbortSignal) => apiFetch<Role[]>('/roles', { signal });
export const getRole = (id: string, signal?: AbortSignal) => apiFetch<Role>(`/roles/${id}`, { signal });
export const createRole = (body: RoleInput) => apiFetch<Role>('/roles', { method: 'POST', json: body });
export const updateRole = (id: string, body: RoleInput) =>
  apiFetch<Role>(`/roles/${id}`, { method: 'PUT', json: body });
export const listPermissions = (signal?: AbortSignal) =>
  apiFetch<PermissionItem[]>('/permissions', { signal });

/** `enabled = false` khi dialog chưa mở, để mỗi dòng trong bảng thành viên không gọi /roles. */
export function useRoles(enabled = true) {
  return useQuery({
    queryKey: roleKeys.all,
    queryFn: ({ signal }) => listRoles(signal),
    staleTime: 60_000,
    enabled,
  });
}
