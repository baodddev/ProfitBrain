import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { lazy } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { RouteError } from '@/components/layout/RouteError';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { appRoutes } from './router';

describe('router', () => {
  // Biên dịch trang + recharts lần đầu có thể mất >5 giây khi chạy cả bộ; nạp trước để test chỉ đo phần render.
  beforeAll(() => import('@/features/dashboard/DashboardPage'), 30_000);

  it('chunk lazy không tải được (tab cũ sau khi deploy) → màn hình tải lại, không trắng trang', async () => {
    const Broken = lazy(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
    renderApp(null, {
      routes: [{ path: '/', element: <Broken />, errorElement: <RouteError /> }],
    });
    expect(await screen.findByRole('heading', { name: 'Không tải được trang' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeInTheDocument();
  });

  it('trang Tổng quan nạp lazy vẫn hiện qua appRoutes', async () => {
    server.use(
      http.get(`${API}/datasets`, () =>
        HttpResponse.json({ items: [], page: 1, pageSize: 100, totalCount: 0 }),
      ),
    );
    renderApp(null, { routes: appRoutes, route: '/dashboard' });
    expect(await screen.findByRole('heading', { name: 'Tổng quan' }, { timeout: 5000 })).toBeInTheDocument();
  });
});
