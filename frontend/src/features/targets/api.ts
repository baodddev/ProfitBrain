import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';

/** KPI cộng dồn được (backend `AlertRule.TargetableKpis`). */
export const TARGETABLE_KPIS = ['revenue', 'gross_profit', 'orders', 'units'] as const;
export type TargetableKpi = (typeof TARGETABLE_KPIS)[number];

/** Khớp `KpiTargetDto` của backend; `month` là ngày đầu tháng. */
export interface KpiTarget {
  id: string;
  datasetId: string;
  kpiCode: TargetableKpi;
  month: string;
  target: number;
}

export const targetKeys = {
  list: (datasetId: string, month: string) => ['kpi-targets', datasetId, month] as const,
};

export function useKpiTargets(datasetId: string, month: string) {
  return useQuery({
    queryKey: targetKeys.list(datasetId, month),
    queryFn: ({ signal }) =>
      apiFetch<KpiTarget[]>(`/kpi-targets?datasetId=${datasetId}&month=${month}`, { signal }),
    enabled: !!datasetId && !!month,
  });
}

/** Lưu các ô đã đổi: có giá trị khác bản lưu → PUT, xoá trống ô đang có → DELETE. */
export function useSaveKpiTargets() {
  const qc = useQueryClient();
  return async (
    datasetId: string,
    month: string,
    saved: KpiTarget[],
    values: Record<TargetableKpi, string>,
  ) => {
    const jobs = TARGETABLE_KPIS.flatMap((kpiCode) => {
      const current = saved.find((t) => t.kpiCode === kpiCode);
      const raw = values[kpiCode].trim();
      if (raw === '')
        return current ? [apiFetch<void>(`/kpi-targets/${current.id}`, { method: 'DELETE' })] : [];
      const target = Number(raw);
      if (current?.target === target) return [];
      return [apiFetch('/kpi-targets', { method: 'PUT', json: { datasetId, month, kpiCode, target } })];
    });
    try {
      await Promise.all(jobs);
    } finally {
      await qc.invalidateQueries({ queryKey: targetKeys.list(datasetId, month) });
    }
  };
}
