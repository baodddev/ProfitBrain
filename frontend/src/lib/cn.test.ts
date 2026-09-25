import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('giữ cỡ chữ tùy chỉnh khi có thêm màu chữ', () => {
    expect(cn('text-label text-muted')).toBe('text-label text-muted');
  });
  it('vẫn ghi đè trong cùng nhóm', () => {
    expect(cn('text-label', 'text-sm')).toBe('text-sm');
    expect(cn('rounded-control', 'rounded-panel')).toBe('rounded-panel');
    expect(cn('px-3 py-3', 'py-2')).toBe('px-3 py-2');
  });
});
