import { describe, expect, it } from 'vitest';
import { ApiError, errorMessage, toApiError } from './errors';

describe('errorMessage', () => {
  it('lỗi mạng', () => {
    expect(errorMessage(new ApiError(0))).toBe('Không kết nối được máy chủ. Kiểm tra mạng và thử lại.');
  });
  it('403 không có body dùng câu mặc định; 403 có title từ handler thì dùng title', () => {
    expect(errorMessage(new ApiError(403))).toBe('Bạn không có quyền thực hiện thao tác này.');
    expect(
      errorMessage(
        new ApiError(403, {
          type: 'https://profitbrain/errors/forbidden',
          title: 'Không thể sửa vai trò hệ thống.',
        }),
      ),
    ).toBe('Không thể sửa vai trò hệ thống.');
  });
  it('413 từ Kestrel (body tiếng Anh) vẫn ra tiếng Việt', () => {
    expect(errorMessage(new ApiError(413, { title: 'Payload Too Large' }))).toBe(
      'File vượt quá giới hạn 50 MB.',
    );
  });
  it('429 có title dùng title; không có title thì dùng Retry-After', () => {
    expect(errorMessage(new ApiError(429, { title: 'Đã hết hạn mức token AI hôm nay.' }))).toBe(
      'Đã hết hạn mức token AI hôm nay.',
    );
    expect(errorMessage(new ApiError(429, {}, 15))).toBe('Thao tác quá nhanh. Vui lòng thử lại sau 15 giây.');
  });
  it('503 dùng Retry-After', () => {
    expect(errorMessage(new ApiError(503, {}, 30))).toBe(
      'Dịch vụ tạm thời gián đoạn. Vui lòng thử lại sau 30 giây.',
    );
  });
  it('500 kèm traceId để tra log', () => {
    expect(errorMessage(new ApiError(500, { title: 'Lỗi hệ thống', traceId: '00-ab' }))).toBe(
      'Lỗi hệ thống (mã tra cứu: 00-ab).',
    );
  });
  it('5xx không có traceId (lỗi từ proxy/middleware) dùng X-Correlation-ID; có traceId thì ưu tiên traceId', async () => {
    const noBody = await toApiError(
      new Response('', { status: 502, headers: { 'X-Correlation-ID': 'abc123' } }),
    );
    expect(errorMessage(noBody)).toBe('Lỗi hệ thống (mã tra cứu: abc123).');
    const withTrace = await toApiError(
      new Response(JSON.stringify({ traceId: '00-ab' }), {
        status: 500,
        headers: { 'X-Correlation-ID': 'abc123' },
      }),
    );
    expect(errorMessage(withTrace)).toBe('Lỗi hệ thống (mã tra cứu: 00-ab).');
  });
  it('409/404/400 dùng title của server', () => {
    expect(errorMessage(new ApiError(409, { title: 'Đã có dataset tên này.' }))).toBe(
      'Đã có dataset tên này.',
    );
  });
  it('lỗi không phải ApiError', () => {
    expect(errorMessage(new Error('x'))).toBe('Đã có lỗi không mong muốn. Vui lòng thử lại.');
  });
});
