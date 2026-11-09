import { describe, expect, it } from 'vitest';
import { safeReturnTo } from './returnTo';

describe('safeReturnTo', () => {
  it('giữ đường dẫn nội bộ kèm query và hash', () => {
    expect(safeReturnTo('/datasets/1?tab=preview#x')).toBe('/datasets/1?tab=preview#x');
  });
  it.each([
    '//evil.com',
    '/\\evil.com',
    'https://evil.com',
    '',
    42,
    undefined,
    '/callback',
    '/callback?code=1',
    '/Callback',
    '/CALLBACK?code=1',
    '/callback#state=1',
    '/callback/extra',
  ])('chặn %s', (value) => {
    expect(safeReturnTo(value)).toBe('/');
  });
});
