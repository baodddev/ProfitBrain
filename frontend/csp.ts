/**
 * CSP của SPA. `vite preview` (e2e) dùng hàm này; frontend/nginx/default.conf.template chép nguyên chuỗi — sửa cả hai.
 * Style cần 'unsafe-inline' vì Recharts/sonner gắn style inline; script thì không (script giao diện ở public/theme-init.js).
 * Không cần frame-src: oidc-client-ts không dùng iframe (automaticSilentRenew tắt, renew bằng refresh token qua fetch).
 */
export function contentSecurityPolicy(connectOrigins: string[]): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    ["connect-src 'self'", ...new Set(connectOrigins)].join(' '),
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}
