import { describe, expect, it } from 'vitest';
import { formatBytes, formatDateOnly, formatDateTime, formatNumber } from './format';

describe('formatNumber', () => {
  it('dùng dấu chấm ngăn nghìn, dấu phẩy thập phân', () => {
    expect(formatNumber(1500000)).toBe('1.500.000');
    expect(formatNumber(1234567.5)).toBe('1.234.567,5');
  });
  it('null/undefined hiện gạch ngang', () => {
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(undefined)).toBe('—');
  });
});

describe('formatDateOnly', () => {
  it('không lệch ngày theo múi giờ', () => {
    expect(formatDateOnly('2026-03-05')).toBe('05/03/2026');
    expect(formatDateOnly('2026-01-01')).toBe('01/01/2026');
  });
  it('giá trị lạ trả nguyên văn, rỗng trả gạch ngang', () => {
    expect(formatDateOnly('abc')).toBe('abc');
    expect(formatDateOnly(null)).toBe('—');
  });
});

describe('formatDateTime', () => {
  it('đổi UTC sang giờ Việt Nam', () => {
    expect(formatDateTime('2026-03-04T17:30:00Z')).toBe('05/03/2026 00:30');
    expect(formatDateTime('2026-09-25T02:05:00+00:00')).toBe('25/09/2026 09:05');
  });
  it('chuỗi không phải ngày trả nguyên văn', () => {
    expect(formatDateTime('không-phải-ngày')).toBe('không-phải-ngày');
  });
});

describe('formatBytes', () => {
  it('đổi sang đơn vị phù hợp', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(formatBytes(50 * 1024 * 1024)).toBe('50 MB');
  });
});
