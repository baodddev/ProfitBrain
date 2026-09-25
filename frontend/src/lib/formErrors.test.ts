import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errors';
import { applyServerErrors } from './formErrors';

describe('applyServerErrors', () => {
  it('gán lỗi 400 vào đúng field của form', () => {
    const setError = vi.fn();
    const err = new ApiError(400, { errors: { fullName: ['Họ tên không được để trống'], other: ['x'] } });
    expect(applyServerErrors(err, setError, ['fullName'])).toBe(true);
    expect(setError).toHaveBeenCalledExactlyOnceWith('fullName', { message: 'Họ tên không được để trống' });
  });
  it('không phải 400 hoặc không khớp field nào → false', () => {
    const setError = vi.fn();
    expect(applyServerErrors(new ApiError(409, { title: 'x' }), setError, ['fullName'])).toBe(false);
    expect(applyServerErrors(new ApiError(400, { errors: { other: ['x'] } }), setError, ['fullName'])).toBe(
      false,
    );
    expect(setError).not.toHaveBeenCalled();
  });
});
