import type { ChartMetric, KpiCode } from './types';

export type KpiFormat = 'currency' | 'percent' | 'count';

export const CHART_METRICS: Record<ChartMetric, { label: string; unit: string }> = {
  revenue: { label: 'Doanh thu', unit: ' ₫' },
  grossProfit: { label: 'Lợi nhuận gộp', unit: ' ₫' },
  orders: { label: 'Số đơn', unit: '' },
};

export interface KpiMeta {
  label: string;
  format: KpiFormat;
  description: string;
}

/** Thứ tự = thứ tự backend trả về và thứ tự thẻ trên dashboard. */
export const KPI_CATALOG: Record<KpiCode, KpiMeta> = {
  revenue: {
    label: 'Doanh thu',
    format: 'currency',
    description: 'Tổng doanh thu bán hàng ghi nhận trong kỳ',
  },
  gross_profit: {
    label: 'Lợi nhuận gộp',
    format: 'currency',
    description: 'Doanh thu trừ giá vốn hàng bán trong kỳ',
  },
  gross_margin_pct: {
    label: 'Biên lợi nhuận gộp',
    format: 'percent',
    description: 'Tỷ suất lợi nhuận gộp trên doanh thu (Lợi nhuận gộp / Doanh thu)',
  },
  orders: {
    label: 'Số đơn',
    format: 'count',
    description: 'Tổng số dòng giao dịch / đơn hàng phát sinh trong kỳ',
  },
  units: {
    label: 'Số lượng bán',
    format: 'count',
    description: 'Tổng số lượng đơn vị sản phẩm đã bán ra',
  },
  discount: {
    label: 'Chiết khấu',
    format: 'currency',
    description: 'Tổng giá trị chiết khấu và giảm giá trên đơn hàng',
  },
  avg_order_value: {
    label: 'Giá trị đơn trung bình',
    format: 'currency',
    description: 'Doanh thu trung bình trên mỗi đơn hàng (Doanh thu / Số đơn)',
  },
};
