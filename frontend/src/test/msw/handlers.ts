import { http, HttpResponse, type RequestHandler } from 'msw';
import { adminMe } from '../fixtures';

/** Base URL của API trong test (khớp VITE_API_BASE_URL ở vite.config.ts). */
export const API = 'https://api.test/api/v1';

/** Mặc định người dùng là Admin; test nào cần vai trò khác thì server.use(...) ghi đè. */
export const handlers: RequestHandler[] = [
  http.get(`${API}/me`, () => HttpResponse.json(adminMe)),
  http.get(`${API}/notifications`, () => HttpResponse.json({ items: [], unreadCount: 0 })),
];
