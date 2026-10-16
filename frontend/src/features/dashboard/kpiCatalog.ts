import type { KpiCode } from './types';

export type KpiFormat = 'currency' | 'percent' | 'count';

/** Thứ tự = thứ tự backend trả về và thứ tự thẻ trên dashboard. */
export const KPI_CATALOG: Record<KpiCode, { label: string; format: KpiFormat }> = {
  revenue: { label: 'Doanh thu', format: 'currency' },
  gross_profit: { label: 'Lợi nhuận gộp', format: 'currency' },
  gross_margin_pct: { label: 'Biên lợi nhuận gộp', format: 'percent' },
  orders: { label: 'Số đơn', format: 'count' },
  units: { label: 'Số lượng bán', format: 'count' },
  discount: { label: 'Chiết khấu', format: 'currency' },
  avg_order_value: { label: 'Giá trị đơn trung bình', format: 'currency' },
};
