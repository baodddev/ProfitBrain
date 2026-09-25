import { describe, expect, it } from 'vitest';
import { readEnv } from './env';

describe('readEnv', () => {
  it('bỏ dấu / ở cuối URL API và app, giữ nguyên authority', () => {
    expect(
      readEnv({
        VITE_OIDC_AUTHORITY: 'https://auth.test/',
        VITE_OIDC_CLIENT_ID: 'profitbrain-spa',
        VITE_API_BASE_URL: 'https://api.test/api/v1/',
        VITE_APP_URL: 'http://localhost:5173/',
      }),
    ).toEqual({
      authority: 'https://auth.test/',
      clientId: 'profitbrain-spa',
      apiBaseUrl: 'https://api.test/api/v1',
      appUrl: 'http://localhost:5173',
    });
  });

  it('báo lỗi nêu tên biến bị thiếu', () => {
    expect(() => readEnv({})).toThrow('VITE_OIDC_AUTHORITY');
  });
});
