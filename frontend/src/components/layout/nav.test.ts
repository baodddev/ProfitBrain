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

  it('dataset.read thấy Dữ liệu ngay sau Tổng quan', () => {
    expect(visibleNav([Permissions.KpiRead, Permissions.DatasetRead]).map((i) => i.label)).toEqual([
      'Tổng quan',
      'Dữ liệu',
    ]);
    expect(firstAllowedPath([Permissions.DatasetRead])).toBe('/datasets');
  });

  it('user.manage thấy Thành viên và Vai trò', () => {
    expect(visibleNav([Permissions.UserManage]).map((i) => i.label)).toEqual(['Thành viên', 'Vai trò']);
    expect(firstAllowedPath([Permissions.UserManage])).toBe('/admin/users');
  });

  it('report.read thấy Báo cáo, kpi.manage thấy Mục tiêu KPI', () => {
    expect(visibleNav([Permissions.ReportRead]).map((i) => i.label)).toEqual(['Báo cáo']);
    expect(visibleNav([Permissions.KpiManage]).map((i) => i.label)).toEqual(['Mục tiêu KPI']);
  });
});

describe('visibleNav audit', () => {
  it('audit.read thấy Nhật ký ở cuối', () => {
    const labels = visibleNav([Permissions.UserManage, Permissions.AuditRead]).map((i) => i.label);
    expect(labels.at(-1)).toBe('Nhật ký');
  });
});
