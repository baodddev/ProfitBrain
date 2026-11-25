import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { ReportsPage } from './ReportsPage';

const routes = [{ path: '/reports/:reportId?', element: <ReportsPage /> }];
const dataset = {
  id: 'd1',
  name: 'Bán lẻ 2025',
  currentVersionId: 'v1',
  minDate: '2025-01-01',
  maxDate: '2025-12-31',
};
const paged = (items: unknown[]) => ({ items, page: 1, pageSize: 20, totalCount: items.length });
const result = {
  period: { from: '2025-01-01', to: '2025-12-31', region: null },
  kpis: {
    revenue: 3000,
    gross_profit: 1500,
    gross_margin_pct: 50,
    orders: 4,
    units: 7,
    discount: 30,
    avg_order_value: 750,
  },
  sections: [
    {
      title: 'Theo danh mục',
      table: [{ category: 'X', revenue: 2900, gross_profit: 1400, orders: 3 }],
      chart: { type: 'bar', title: 'Theo danh mục', x: 'category', y: 'revenue', data: [] },
    },
  ],
  summary: '## Nhận xét\n- Doanh thu **tăng**.',
};
const report = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  type: 'ai_summary',
  datasetId: 'd1',
  datasetName: 'Bán lẻ 2025',
  from: '2025-01-01',
  to: '2025-12-31',
  region: null,
  status: 'Completed',
  error: null,
  createdAt: '2026-10-17T00:00:00Z',
  completedAt: '2026-10-17T00:00:10Z',
  result,
  ...over,
});
const failed = { status: 'Failed', error: 'Không tạo được báo cáo, vui lòng thử lại.', result: null };

function mockBase(list: unknown[] = []) {
  server.use(
    http.get(`${API}/datasets`, () => HttpResponse.json(paged([dataset]))),
    http.get(`${API}/reports`, () => HttpResponse.json(paged(list))),
    http.get(`${API}/metrics/breakdown`, () =>
      HttpResponse.json([{ key: 'Miền Bắc', revenue: 1, grossProfit: 1, orders: 1 }]),
    ),
  );
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:report');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.useRealTimers());

describe('ReportsPage', () => {
  it('creates a report and polls until completed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockBase();
    let body: unknown;
    let gets = 0;
    server.use(
      http.post(`${API}/reports`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 'r1' }, { status: 202 });
      }),
      http.get(`${API}/reports/r1`, () => {
        gets++;
        return HttpResponse.json(gets === 1 ? report({ status: 'Pending', result: null }) : report());
      }),
    );
    renderApp(null, { routes, route: '/reports' });

    await userEvent.click(await screen.findByRole('button', { name: 'Tạo báo cáo' }));
    const year = new Date().getFullYear() - 1;
    await waitFor(() =>
      expect(body).toEqual({
        type: 'ai_summary',
        from: `${year}-01-01`,
        to: `${year}-12-31`,
        datasetIds: ['d1'],
      }),
    );
    expect(await screen.findByText(/Đang tạo báo cáo/)).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(await screen.findByRole('heading', { name: 'Theo danh mục' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Nhận xét' })).toBeInTheDocument();
    expect(screen.getByText('Doanh thu')).toBeInTheDocument();
  });

  it('drops a picked region that the new period no longer has', async () => {
    mockBase();
    let body: Record<string, unknown> = {};
    server.use(
      http.get(`${API}/metrics/breakdown`, ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get('from')?.startsWith('2020')
            ? []
            : [{ key: 'Miền Bắc', revenue: 1, grossProfit: 1, orders: 1 }],
        ),
      ),
      http.post(`${API}/reports`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: 'r1' }, { status: 202 });
      }),
      http.get(`${API}/reports/r1`, () => HttpResponse.json(report())),
    );
    renderApp(null, { routes, route: '/reports' });

    const region = await screen.findByLabelText('Khu vực');
    await screen.findByRole('option', { name: 'Miền Bắc' });
    await userEvent.selectOptions(region, 'Miền Bắc');
    const from = screen.getByLabelText('Từ ngày');
    await userEvent.clear(from);
    await userEvent.type(from, '2020-01-01');
    await waitFor(() => expect(screen.queryByRole('option', { name: 'Miền Bắc' })).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Tạo báo cáo' }));

    await waitFor(() => expect(body.from).toBe('2020-01-01'));
    expect(body).not.toHaveProperty('region');
  });

  it('downloads pdf', async () => {
    mockBase([report()]);
    let format = '';
    server.use(
      http.get(`${API}/reports/r1`, () => HttpResponse.json(report())),
      http.get(`${API}/reports/r1/download`, ({ request }) => {
        format = new URL(request.url).searchParams.get('format') ?? '';
        return new HttpResponse(new Blob(['%PDF']), {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename=bao-cao.pdf',
          },
        });
      }),
    );
    renderApp(null, { routes, route: '/reports/r1' });

    await userEvent.click(await screen.findByRole('button', { name: 'Tải PDF' }));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    expect(format).toBe('pdf');
  });

  it('viewer cannot create or download', async () => {
    mockBase([report()]);
    server.use(
      http.get(`${API}/me`, () => HttpResponse.json(viewerMe)),
      http.get(`${API}/reports/r1`, () => HttpResponse.json(report())),
    );
    renderApp(null, { routes, route: '/reports/r1' });

    expect(await screen.findByRole('heading', { name: 'Theo danh mục' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo báo cáo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tải PDF' })).not.toBeInTheDocument();
  });

  it('failed report shows error', async () => {
    mockBase([report(failed)]);
    server.use(http.get(`${API}/reports/r1`, () => HttpResponse.json(report(failed))));
    renderApp(null, { routes, route: '/reports/r1' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tạo được báo cáo, vui lòng thử lại.');
  });

  it('fills dataset date range when Theo kỳ dữ liệu is clicked and blocks invalid date order', async () => {
    mockBase();
    renderApp(null, { routes, route: '/reports' });
    await userEvent.click(await screen.findByRole('button', { name: 'Theo kỳ dữ liệu' }));
    expect(screen.getByLabelText('Từ ngày')).toHaveValue('2025-01-01');
    expect(screen.getByLabelText('Đến ngày')).toHaveValue('2025-12-31');

    const from = screen.getByLabelText('Từ ngày');
    await userEvent.clear(from);
    await userEvent.type(from, '2026-06-01');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo báo cáo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ngày bắt đầu phải trước ngày kết thúc.');
  });
});
