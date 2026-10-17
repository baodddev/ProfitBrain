import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from './csp.ts';

describe('contentSecurityPolicy', () => {
  it('chỉ cho kết nối tới API và Identity, chặn nhúng khung', () => {
    expect(contentSecurityPolicy(['https://api.test', 'https://auth.test'])).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; " +
        "img-src 'self' data:; connect-src 'self' https://api.test https://auth.test; " +
        "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
    );
  });

  it('script không được inline', () => {
    const script = contentSecurityPolicy([])
      .split('; ')
      .find((d) => d.startsWith('script-src'));
    expect(script).toBe("script-src 'self'");
  });
});
