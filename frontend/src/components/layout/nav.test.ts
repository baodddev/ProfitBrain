import { describe, expect, it } from 'vitest';
import { Permissions } from '@/auth/permissions';
import { firstAllowedPath, visibleNav } from './nav';

describe('firstAllowedPath', () => {
  it('không có mục điều hướng nào được phép → trang hồ sơ', () => {
    expect(firstAllowedPath([])).toBe('/me/profile');
  });

  it('có kpi.read → trang chủ là Tổng quan', () => {
    expect(firstAllowedPath([Permissions.KpiRead])).toBe('/dashboard');
  });
});

describe('visibleNav', () => {
  it('analysis.use thấy mục Phân tích AI', () => {
    expect(visibleNav([Permissions.AnalysisUse]).map((i) => i.label)).toContain('Phân tích AI');
    expect(visibleNav([Permissions.KpiRead]).map((i) => i.label)).not.toContain('Phân tích AI');
  });

  it('report.read thấy Báo cáo, kpi.manage thấy Mục tiêu KPI', () => {
    expect(visibleNav([Permissions.ReportRead]).map((i) => i.label)).toEqual(['Báo cáo']);
    expect(visibleNav([Permissions.KpiManage]).map((i) => i.label)).toEqual(['Mục tiêu KPI']);
  });
});
