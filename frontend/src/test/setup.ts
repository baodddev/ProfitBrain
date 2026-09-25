// Chạy test ở múi giờ lệch âm so với UTC để lộ lỗi lệch ngày (vd. new Date('2026-03-05') thành 04/03).
process.env.TZ = 'America/New_York';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { configureApiClient } from '@/api/client';
import { server } from './msw/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() =>
  configureApiClient({
    getAccessToken: async () => 'test-token',
    renewAccessToken: async () => null,
    onUnauthenticated: () => {},
  }),
);
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());
