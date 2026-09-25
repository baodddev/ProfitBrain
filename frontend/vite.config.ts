/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Redirect URI đăng ký ở Identity là http://localhost:5173/callback, phải khớp chính xác.
  server: { port: 5173, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    env: {
      VITE_OIDC_AUTHORITY: 'https://auth.test/',
      VITE_OIDC_CLIENT_ID: 'profitbrain-spa',
      VITE_API_BASE_URL: 'https://api.test/api/v1',
      VITE_APP_URL: 'http://localhost:5173',
    },
  },
});
