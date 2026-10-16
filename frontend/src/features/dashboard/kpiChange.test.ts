import { describe, expect, it } from 'vitest';
import { kpiChange } from './kpiChange';

describe('kpiChange', () => {
  it('phần trăm so với kỳ trước', () => {
    expect(kpiChange('revenue', 3000, 400)).toEqual({ text: '+650%', direction: 'up' });
    expect(kpiChange('revenue', 300, 400)).toEqual({ text: '-25%', direction: 'down' });
    expect(kpiChange('orders', 3, 3)).toEqual({ text: '0%', direction: 'flat' });
  });

  it('kỳ trước bằng 0 → không so sánh được', () => {
    expect(kpiChange('revenue', 5, 0)).toBeNull();
  });

  it('biên lợi nhuận so bằng điểm phần trăm', () => {
    expect(kpiChange('gross_margin_pct', 50, 25, 400)).toEqual({ text: '+25 điểm', direction: 'up' });
    expect(kpiChange('gross_margin_pct', 20, 22.5, 400)).toEqual({ text: '-2,5 điểm', direction: 'down' });
  });

  it('kỳ trước không có doanh thu → biên lợi nhuận không so sánh được', () => {
    expect(kpiChange('gross_margin_pct', 50, 0, 0)).toBeNull();
  });
});
