import { apiFetch } from '@/api/client';
import type { PagedResult } from '@/api/types';
import type { Invitation, UserItem } from './types';

export const USERS_PAGE_SIZE = 20;

export const userKeys = {
  all: ['users'] as const,
  list: (p: { page: number; search: string }) => ['users', 'list', p] as const,
};

export function listUsers(p: { page: number; search: string }, signal?: AbortSignal) {
  const qs = new URLSearchParams({ page: String(p.page), pageSize: String(USERS_PAGE_SIZE) });
  if (p.search) qs.set('search', p.search);
  return apiFetch<PagedResult<UserItem>>(`/users?${qs}`, { signal });
}

export const inviteUser = (body: { email: string; roleId: string }) =>
  apiFetch<Invitation>('/users/invitations', { method: 'POST', json: body });

export const assignRoles = (userId: string, roleIds: string[]) =>
  apiFetch<void>(`/users/${userId}/roles`, { method: 'PUT', json: { roleIds } });

export const setUserStatus = (userId: string, status: 'Active' | 'Locked') =>
  apiFetch<void>(`/users/${userId}/status`, { method: 'PUT', json: { status } });
