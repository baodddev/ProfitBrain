import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { PagedResult } from '@/api/types';
import type { CreateReportInput, Report } from './types';

export const reportKeys = {
  list: ['reports', 'list'] as const,
  detail: (id: string) => ['reports', 'detail', id] as const,
};

/** Agent mất 5–30 giây; poll trong lúc Worker đang tạo. */
const POLL_MS = 3000;

export function useReports() {
  return useQuery({
    queryKey: reportKeys.list,
    queryFn: ({ signal }) => apiFetch<PagedResult<Report>>('/reports?pageSize=50', { signal }),
    select: (r) => r.items,
  });
}

export function useReport(id: string) {
  return useQuery({
    queryKey: reportKeys.detail(id),
    queryFn: ({ signal }) => apiFetch<Report>(`/reports/${id}`, { signal }),
    refetchInterval: (q) => (q.state.data?.status === 'Pending' ? POLL_MS : false),
  });
}

export function useCreateReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ datasetId, from, to, region }: CreateReportInput) =>
      apiFetch<{ id: string }>('/reports', {
        method: 'POST',
        json: { type: 'ai_summary', from, to, datasetIds: [datasetId], ...(region ? { region } : {}) },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.list }),
  });
}
