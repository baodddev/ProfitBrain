import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { configDefaults } from 'vitest/config';
import { contentSecurityPolicy } from './csp.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    // Redirect URI đăng ký ở Identity là http://localhost:5173/callback, phải khớp chính xác.
    server: { port: 5173, strictPort: true },
    // Entry ~720 kB (~220 kB gzip) là react-dom/router/zod/oidc mà mọi trang đều cần; trang nặng đã lazy.
    // Mục tiêu FE-7 là JS ban đầu < 250 kB gzip; cảnh báo lại nếu entry phình thêm.
    build: { chunkSizeWarningLimit: 750 },
    // e2e chạy trên bản build với cùng CSP như nginx triển khai.
    preview: {
      port: 5173,
      strictPort: true,
      headers: {
        'Content-Security-Policy': contentSecurityPolicy(
          [env.VITE_API_BASE_URL, env.VITE_OIDC_AUTHORITY].filter(Boolean).map((u) => new URL(u).origin),
        ),
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      exclude: [...configDefaults.exclude, 'e2e/**'],
      css: false,
      env: {
        VITE_OIDC_AUTHORITY: 'https://auth.test/',
        VITE_OIDC_CLIENT_ID: 'profitbrain-spa',
        VITE_API_BASE_URL: 'https://api.test/api/v1',
        VITE_APP_URL: 'http://localhost:5173',
      },
    },
  };
});
