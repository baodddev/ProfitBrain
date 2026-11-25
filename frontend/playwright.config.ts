import { defineConfig } from '@playwright/test';

/**
 * E2E với stack dev thật: docker compose + Identity (5001) + Api (5002) + Worker phải đang chạy (xem backend/README.md).
 * Chạy trên bản build + `vite preview` để có cùng CSP như nginx. Cổng 5173 vì redirect URI ở Identity cố định.
 */
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 120_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    ignoreHTTPSErrors: true,
    channel: process.env.PW_CHANNEL ?? 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: process.env.VISUAL_QA
    ? undefined
    : {
        // Chỉ có .env.development; bản build e2e dùng chính các URL dev đó.
        command: 'npx vite build --mode development && npx vite preview --mode development',
        url: 'http://localhost:5173',
        // Không dùng lại server đang chạy: dev server (npm run dev) không có CSP nên kiểm tra CSP sẽ vô nghĩa.
        reuseExistingServer: false,
        timeout: 180_000,
      },
});
