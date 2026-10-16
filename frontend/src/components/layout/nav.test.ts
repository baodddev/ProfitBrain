import { describe, expect, it } from 'vitest';
import { Permissions } from '@/auth/permissions';
import { firstAllowedPath } from './nav';

describe('firstAllowedPath', () => {
  it('không có mục điều hướng nào được phép → trang hồ sơ', () => {
    expect(firstAllowedPath([])).toBe('/me/profile');
  });

  it('có kpi.read → trang chủ là Tổng quan', () => {
    expect(firstAllowedPath([Permissions.KpiRead])).toBe('/dashboard');
  });
});
