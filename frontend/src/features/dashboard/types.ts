/** Khớp DTO backend `ProfitBrain.Application.Analytics` (Sprint 3). */
export type KpiCode =
  'revenue' | 'gross_profit' | 'gross_margin_pct' | 'orders' | 'units' | 'discount' | 'avg_order_value';

// shortcut: số tiền là number JSON nên mất chính xác khi tổng ≥ 9e15; đổi API sang chuỗi nếu tenant lớn tới mức đó.
export interface KpiValue {
  code: KpiCode;
  value: number;
  previous: number;
}

export interface KpiSummary {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  kpis: KpiValue[];
}

export interface MetricRow {
  key: string | null;
  revenue: number;
  grossProfit: number;
  orders: number;
}

export type ChartMetric = 'revenue' | 'grossProfit' | 'orders';

export type TimeseriesGranularity = 'month' | 'day';

export interface DatasetOption {
  id: string;
  name: string;
  currentVersionId: string | null;
  rowCount?: number | null;
  minDate: string | null;
  maxDate: string | null;
}

export interface AnalyticsFilter {
  datasetId: string;
  from: string;
  to: string;
  region?: string;
}

export type BreakdownDimension = 'category' | 'region' | 'channel' | 'customer_segment' | 'product_name';
