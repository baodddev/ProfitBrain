import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { PagedResult } from '@/api/types';
import type {
  AnalyticsFilter,
  BreakdownDimension,
  DatasetOption,
  KpiSummary,
  MetricRow,
  TimeseriesGranularity,
} from './types';

export const dashboardKeys = {
  datasets: ['dashboard', 'datasets'] as const,
  summary: (f: AnalyticsFilter) => ['dashboard', 'summary', f] as const,
  timeseries: (f: AnalyticsFilter, g: TimeseriesGranularity = 'month') =>
    ['dashboard', 'timeseries', f, g] as const,
  breakdown: (f: AnalyticsFilter, d: BreakdownDimension) => ['dashboard', 'breakdown', d, f] as const,
  top: (f: AnalyticsFilter) => ['dashboard', 'top', f] as const,
};

const query = (f: AnalyticsFilter, extra: Record<string, string> = {}) => {
  const p = new URLSearchParams({ datasetId: f.datasetId, from: f.from, to: f.to, ...extra });
  if (f.region) p.set('region', f.region);
  return p.toString();
};

// Backend cache theo version 1 giờ; phía client chỉ cần tránh gọi lại khi đổi qua lại bộ lọc.
const staleTime = 5 * 60_000;

export function useDatasetOptions() {
  return useQuery({
    queryKey: dashboardKeys.datasets,
    queryFn: ({ signal }) => apiFetch<PagedResult<DatasetOption>>('/datasets?pageSize=100', { signal }),
    select: (r) => r.items,
  });
}

export function useKpiSummary(f: AnalyticsFilter | null) {
  return useQuery({
    queryKey: dashboardKeys.summary(f!),
    queryFn: ({ signal }) => apiFetch<KpiSummary>(`/kpis/summary?${query(f!)}`, { signal }),
    enabled: f !== null,
    staleTime,
    placeholderData: keepPreviousData,
  });
}

export function useTimeseries(f: AnalyticsFilter | null, granularity: TimeseriesGranularity = 'month') {
  return useQuery({
    queryKey: dashboardKeys.timeseries(f!, granularity),
    queryFn: ({ signal }) =>
      apiFetch<MetricRow[]>(`/metrics/timeseries?${query(f!, { granularity })}`, { signal }),
    enabled: f !== null,
    staleTime,
  });
}

export function useBreakdown(f: AnalyticsFilter | null, dimension: BreakdownDimension) {
  return useQuery({
    queryKey: dashboardKeys.breakdown(f!, dimension),
    queryFn: ({ signal }) =>
      apiFetch<MetricRow[]>(`/metrics/breakdown?${query(f!, { dimension })}`, { signal }),
    enabled: f !== null,
    staleTime,
  });
}

export function useTopProducts(f: AnalyticsFilter | null) {
  return useQuery({
    queryKey: dashboardKeys.top(f!),
    queryFn: ({ signal }) => apiFetch<MetricRow[]>(`/metrics/top?${query(f!, { limit: '10' })}`, { signal }),
    enabled: f !== null,
    staleTime,
  });
}
