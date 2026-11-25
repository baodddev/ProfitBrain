import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { PagedResult } from '@/api/types';
import type { AnalysisMessage, AnalysisSession } from './types';

export const analysisKeys = {
  sessions: ['analysis', 'sessions'] as const,
  messages: (sessionId: string) => ['analysis', 'messages', sessionId] as const,
};

export function useSessions() {
  return useQuery({
    queryKey: analysisKeys.sessions,
    queryFn: ({ signal }) =>
      apiFetch<PagedResult<AnalysisSession>>('/analysis/sessions?pageSize=50', { signal }),
    select: (r) => r.items,
  });
}

export function useCreateSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (datasetId: string) =>
      apiFetch<AnalysisSession>('/analysis/sessions', { method: 'POST', json: { datasetIds: [datasetId] } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: analysisKeys.sessions }),
  });
}

export function useDeleteSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) =>
      apiFetch<void>(`/analysis/sessions/${sessionId}`, { method: 'DELETE' }),
    onSuccess: (_, sessionId) => {
      qc.removeQueries({ queryKey: analysisKeys.messages(sessionId) });
      return qc.invalidateQueries({ queryKey: analysisKeys.sessions });
    },
  });
}

export function useMessages(sessionId: string) {
  return useQuery({
    queryKey: analysisKeys.messages(sessionId),
    queryFn: ({ signal }) =>
      apiFetch<AnalysisMessage[]>(`/analysis/sessions/${sessionId}/messages`, { signal }),
  });
}

export function useFeedback(sessionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, value }: { messageId: string; value: 1 | -1 }) =>
      apiFetch<void>(`/analysis/messages/${messageId}/feedback`, { method: 'POST', json: { value } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: analysisKeys.messages(sessionId) }),
  });
}
