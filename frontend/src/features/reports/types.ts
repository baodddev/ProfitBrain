import type { AgentChartSpec } from '@/features/analysis/types';
import type { KpiCode } from '@/features/dashboard/types';

export type ReportStatus = 'Pending' | 'Completed' | 'Failed';

/** Một section của `POST /report` (agent): bảng số liệu + biểu đồ vẽ từ chính bảng đó. */
export interface ReportSection {
  title: string;
  table: Record<string, unknown>[];
  chart: Omit<AgentChartSpec, 'data'> & { data?: unknown[] };
}

/** JSON nguyên bản của agent, backend lưu ở `reports.result`. */
export interface ReportResult {
  period: { from: string; to: string; region: string | null };
  kpis: Partial<Record<KpiCode, number>>;
  sections: ReportSection[];
  summary: string;
}

/** Khớp `ReportDto` của backend. */
export interface Report {
  id: string;
  type: 'ai_summary';
  datasetId: string;
  datasetName: string;
  from: string;
  to: string;
  region: string | null;
  status: ReportStatus;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
  result: ReportResult | null;
}

export interface CreateReportInput {
  datasetId: string;
  from: string;
  to: string;
  region?: string;
}
