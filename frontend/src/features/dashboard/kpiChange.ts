import { formatNumber } from '@/lib/format';
import type { KpiCode } from './types';

export interface KpiChange {
  text: string;
  direction: 'up' | 'down' | 'flat';
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * So với kỳ trước: % thay đổi; riêng biên lợi nhuận (đã là %) dùng chênh lệch điểm.
 * Kỳ trước bằng 0 thì không có % nào có nghĩa → null; biên lợi nhuận kỳ trước không xác định khi
 * kỳ trước không có doanh thu (backend trả 0) → cũng null.
 */
export function kpiChange(
  code: KpiCode,
  value: number,
  previous: number,
  previousRevenue?: number,
): KpiChange | null {
  const isMargin = code === 'gross_margin_pct';
  if (isMargin ? previousRevenue === 0 : previous === 0) return null;
  const delta = round1(isMargin ? value - previous : ((value - previous) / Math.abs(previous)) * 100);
  const direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const text = `${delta > 0 ? '+' : ''}${formatNumber(delta)}${isMargin ? ' điểm' : '%'}`;
  return { text, direction };
}
