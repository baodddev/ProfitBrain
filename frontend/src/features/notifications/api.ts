import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { NotificationList } from './types';

export const notificationKeys = {
  all: ['notifications'] as const,
  unread: ['notifications', 'unread'] as const,
  recent: ['notifications', 'recent'] as const,
};

/** Polling thay cho SignalR (spec agent-integration, Sprint 5). */
const POLL_MS = 30_000;

export function useNotifications() {
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: ({ signal }) => apiFetch<NotificationList>('/notifications?unread=true', { signal }),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
  });
}

/** 50 thông báo gần nhất (cả đã đọc và chưa đọc), chỉ tải khi người dùng chuyển sang tab "Gần đây". */
export function useRecentNotifications(enabled: boolean) {
  return useQuery({
    queryKey: notificationKeys.recent,
    queryFn: ({ signal }) => apiFetch<NotificationList>('/notifications?unread=false', { signal }),
    enabled,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/notifications/${id}/read`, { method: 'PUT' }),
    onSettled: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<void>('/notifications/read-all', { method: 'POST' }),
    onSettled: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}
