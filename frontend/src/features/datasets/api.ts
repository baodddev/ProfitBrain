import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import type { PagedResult } from '@/api/types';
import type {
  Dataset,
  DatasetField,
  DatasetPreview,
  DatasetSchema,
  DatasetSummary,
  DatasetVersion,
  DatasetVersionSummary,
} from './types';

export const DATASETS_PAGE_SIZE = 20;
export const VERSIONS_PAGE_SIZE = 10;

export const datasetKeys = {
  all: ['datasets'] as const,
  list: (p: { page: number; search: string }) => ['datasets', 'list', p] as const,
  detail: (id: string) => ['datasets', 'detail', id] as const,
  versions: (id: string, page: number) => ['datasets', 'detail', id, 'versions', page] as const,
  version: (id: string, vid: string) => ['datasets', 'detail', id, 'version', vid] as const,
  preview: (id: string) => ['datasets', 'detail', id, 'preview'] as const,
  fields: ['datasets', 'fields'] as const,
};

export function listDatasets(p: { page: number; search: string }, signal?: AbortSignal) {
  const qs = new URLSearchParams({ page: String(p.page), pageSize: String(DATASETS_PAGE_SIZE) });
  if (p.search) qs.set('search', p.search);
  return apiFetch<PagedResult<DatasetSummary>>(`/datasets?${qs}`, { signal });
}

export const createDataset = (body: { name: string; description: string | null }) =>
  apiFetch<Dataset>('/datasets', { method: 'POST', json: body });

export const getDataset = (id: string, signal?: AbortSignal) =>
  apiFetch<Dataset>(`/datasets/${id}`, { signal });

export const deleteDataset = (id: string) => apiFetch<void>(`/datasets/${id}`, { method: 'DELETE' });

export const listVersions = (id: string, page: number, signal?: AbortSignal) =>
  apiFetch<PagedResult<DatasetVersionSummary>>(
    `/datasets/${id}/versions?page=${page}&pageSize=${VERSIONS_PAGE_SIZE}`,
    { signal },
  );

export const getVersion = (id: string, vid: string, signal?: AbortSignal) =>
  apiFetch<DatasetVersion>(`/datasets/${id}/versions/${vid}`, { signal });

export const confirmMapping = (id: string, vid: string, schema: DatasetSchema) =>
  apiFetch<void>(`/datasets/${id}/versions/${vid}/mapping`, { method: 'POST', json: schema });

export const getPreview = (id: string, signal?: AbortSignal) =>
  apiFetch<DatasetPreview>(`/datasets/${id}/preview?limit=100`, { signal });

export const listFields = (signal?: AbortSignal) => apiFetch<DatasetField[]>('/datasets/fields', { signal });

export function useDatasetFields() {
  return useQuery({
    queryKey: datasetKeys.fields,
    queryFn: ({ signal }) => listFields(signal),
    staleTime: Infinity,
  });
}
