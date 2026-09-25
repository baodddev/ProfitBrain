import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { Permission } from '@/auth/permissions';
import type { Me, Session } from './types';

export const meKeys = { me: ['me'] as const, sessions: ['me', 'sessions'] as const };

export const getMe = (signal?: AbortSignal) => apiFetch<Me>('/me', { signal });

export function useMe() {
  // Permission ở backend cache 5 phút nên frontend cũng coi /me là mới trong 5 phút.
  return useQuery({ queryKey: meKeys.me, queryFn: ({ signal }) => getMe(signal), staleTime: 5 * 60_000 });
}

export function useHasPermission(permission: Permission): boolean {
  const { data } = useMe();
  return data?.permissions.includes(permission) ?? false;
}

export const updateProfile = (fullName: string) =>
  apiFetch<void>('/me/profile', { method: 'PUT', json: { fullName } });

export const listSessions = (signal?: AbortSignal) => apiFetch<Session[]>('/me/sessions', { signal });

export const revokeSession = (id: string) =>
  apiFetch<void>(`/me/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
