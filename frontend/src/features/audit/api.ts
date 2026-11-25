import { apiFetch } from '@/api/client';
import type { PagedResult } from '@/api/types';
import type { AuditLog } from './types';

export const AUDIT_PAGE_SIZE = 20;

export const auditKeys = {
  all: ['audit-logs'] as const,
  list: (page: number, action = '') => ['audit-logs', 'list', page, action] as const,
};

export function listAuditLogs(page: number, signal?: AbortSignal, action = '') {
  const qs = new URLSearchParams({ page: String(page), pageSize: String(AUDIT_PAGE_SIZE) });
  if (action) qs.set('action', action);
  return apiFetch<PagedResult<AuditLog>>(`/audit-logs?${qs}`, { signal });
}
