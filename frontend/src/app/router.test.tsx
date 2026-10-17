import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { lazy } from 'react';
import { describe, expect, it } from 'vitest';
import { RouteError } from '@/components/layout/RouteError';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { appRoutes } from './router';

describe('router', () => {
  it('chunk lazy không tải được (tab cũ sau khi deploy) → màn hình tải lại, không trắng trang', async () => {
    const Broken = lazy(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
    renderApp(null, {
      routes: [{ path: '/', element: <Broken />, errorElement: <RouteError /> }],
    });
    expect(await screen.findByRole('heading', { name: 'Không tải được trang' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeInTheDocument();
  });

  // Lần import đầu tiên phải biên dịch cả trang và recharts: khi chạy cả bộ có thể quá 5 giây.
  it('trang Tổng quan nạp lazy vẫn hiện qua appRoutes', { timeout: 15_000 }, async () => {
    server.use(
      http.get(`${API}/datasets`, () =>
        HttpResponse.json({ items: [], page: 1, pageSize: 100, totalCount: 0 }),
      ),
    );
    renderApp(null, { routes: appRoutes, route: '/dashboard' });
    expect(
      await screen.findByRole('heading', { name: 'Tổng quan' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
  });
});
