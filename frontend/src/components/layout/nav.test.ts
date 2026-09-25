import { describe, expect, it } from 'vitest';
import { firstAllowedPath } from './nav';

describe('firstAllowedPath', () => {
  it('không có mục điều hướng nào được phép → trang hồ sơ', () => {
    expect(firstAllowedPath([])).toBe('/me/profile');
  });
});
