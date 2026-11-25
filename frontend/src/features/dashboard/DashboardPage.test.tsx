import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { DashboardPage } from './DashboardPage';

const dataset = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  name: 'Bán lẻ 2025',
  description: null,
  currentVersionId: 'v1',
  rowCount: 4,
  minDate: '2025-01-01',
  maxDate: '2025-02-28',
  lastImportedAt: '2025-03-01T00:00:00Z',
  createdAt: '2025-03-01T00:00:00Z',
  ...over,
});

const paged = (items: unknown[]) => ({ items, page: 1, pageSize: 100, totalCount: items.length });

const summary = {
  from: '2025-01-01',
  to: '2025-02-28',
  previousFrom: '2024-11-03',
  previousTo: '2024-12-31',
  kpis: [
    { code: 'revenue', value: 3000, previous: 400 },
    { code: 'gross_profit', value: 1500, previous: 100 },
    { code: 'gross_margin_pct', value: 50, previous: 25 },
    { code: 'orders', value: 3, previous: 1 },
    { code: 'units', value: 6, previous: 1 },
    { code: 'discount', value: 30, previous: 0 },
    { code: 'avg_order_value', value: 1000, previous: 400 },
  ],
};

function mockAnalytics(onSummary?: (url: URL) => void) {
  server.use(
    http.get(`${API}/kpis/summary`, ({ request }) => {
      onSummary?.(new URL(request.url));
      return HttpResponse.json(summary);
    }),
    http.get(`${API}/metrics/timeseries`, () =>
      HttpResponse.json([{ key: '2025-01', revenue: 1500, grossProfit: 900, orders: 2 }]),
    ),
    http.get(`${API}/metrics/breakdown`, () =>
      HttpResponse.json([
        { key: 'Nam', revenue: 2000, grossProfit: 1100, orders: 2 },
        { key: 'Bắc', revenue: 1000, grossProfit: 400, orders: 1 },
      ]),
    ),
    http.get(`${API}/metrics/top`, () =>
      HttpResponse.json([{ key: 'A', revenue: 2500, grossProfit: 1000, orders: 2 }]),
    ),
  );
}

describe('DashboardPage', () => {
  it('hiện 7 KPI của dataset đầu tiên có dữ liệu', async () => {
    let requested: URL | undefined;
    server.use(
      http.get(`${API}/datasets`, () =>
        HttpResponse.json(paged([dataset({ id: 'empty', currentVersionId: null }), dataset()])),
      ),
    );
    mockAnalytics((url) => (requested = url));
    renderApp(<DashboardPage />, { route: '/dashboard', path: '/dashboard' });

    expect(await screen.findByText('3.000')).toBeInTheDocument();
    for (const label of [
      'Doanh thu',
      'Lợi nhuận gộp',
      'Biên lợi nhuận gộp',
      'Số đơn',
      'Số lượng bán',
      'Chiết khấu',
      'Giá trị đơn trung bình',
    ])
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getByText('+650%')).toBeInTheDocument();
    expect(requested?.searchParams.get('datasetId')).toBe('d1');
    expect(requested?.searchParams.get('from')).toBe('2025-01-01');
    expect(requested?.searchParams.get('to')).toBe('2025-02-28');
  });

  it('biểu đồ lỗi → báo lỗi, không nói "không có dữ liệu"', async () => {
    server.use(http.get(`${API}/datasets`, () => HttpResponse.json(paged([dataset()]))));
    mockAnalytics();
    server.use(http.get(`${API}/metrics/breakdown`, () => new HttpResponse(null, { status: 500 })));
    renderApp(<DashboardPage />, { route: '/dashboard', path: '/dashboard' });

    expect((await screen.findAllByText('Không tải được biểu đồ.')).length).toBe(3);
    expect(screen.queryByText('Không có dữ liệu trong kỳ này.')).not.toBeInTheDocument();
  });

  it('danh sách dataset lỗi → báo lỗi, không nói chưa có dữ liệu', async () => {
    server.use(http.get(`${API}/datasets`, () => new HttpResponse(null, { status: 500 })));
    renderApp(<DashboardPage />, { route: '/dashboard', path: '/dashboard' });

    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được danh sách dữ liệu');
    expect(screen.queryByText('Chưa có dữ liệu để phân tích')).not.toBeInTheDocument();
  });

  it('không dataset nào có dữ liệu → trạng thái trống, không gọi KPI', async () => {
    let called = false;
    server.use(
      http.get(`${API}/datasets`, () => HttpResponse.json(paged([dataset({ currentVersionId: null })]))),
    );
    mockAnalytics(() => (called = true));
    renderApp(<DashboardPage />, { route: '/dashboard', path: '/dashboard' });

    expect(await screen.findByText('Chưa có dữ liệu để phân tích')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Tải dữ liệu lên' })).toHaveAttribute('href', '/datasets');
    expect(called).toBe(false);
  });

  it('chọn khu vực → KPI lọc theo khu vực', async () => {
    const regions: (string | null)[] = [];
    server.use(http.get(`${API}/datasets`, () => HttpResponse.json(paged([dataset()]))));
    mockAnalytics((url) => regions.push(url.searchParams.get('region')));
    renderApp(<DashboardPage />, { route: '/dashboard', path: '/dashboard' });

    await userEvent.selectOptions(
      await screen.findByLabelText('Khu vực'),
      await screen.findByRole('option', { name: 'Nam' }),
    );

    await screen.findByText('3.000');
    expect(regions).toContain('Nam');
  });

  it('chuyển xem theo ngày và phân rã theo phân khúc khách hàng', async () => {
    const granularities: (string | null)[] = [];
    const dimensions: (string | null)[] = [];
    server.use(http.get(`${API}/datasets`, () => HttpResponse.json(paged([dataset()]))));
    mockAnalytics();
    server.use(
      http.get(`${API}/metrics/timeseries`, ({ request }) => {
        granularities.push(new URL(request.url).searchParams.get('granularity'));
        return HttpResponse.json([{ key: '2025-01-01', revenue: 1500, grossProfit: 900, orders: 2 }]);
      }),
      http.get(`${API}/metrics/breakdown`, ({ request }) => {
        dimensions.push(new URL(request.url).searchParams.get('dimension'));
        return HttpResponse.json([{ key: 'VIP', revenue: 2000, grossProfit: 1100, orders: 2 }]);
      }),
    );
    renderApp(<DashboardPage />, { route: '/dashboard', path: '/dashboard' });

    await screen.findByText('3.000');
    await userEvent.click(screen.getByRole('button', { name: 'Theo ngày' }));
    expect(await screen.findByRole('heading', { name: 'Doanh thu theo ngày' })).toBeInTheDocument();
    expect(granularities).toContain('day');

    await userEvent.click(screen.getByRole('button', { name: 'Theo phân khúc' }));
    expect(await screen.findByRole('heading', { name: 'Doanh thu theo phân khúc' })).toBeInTheDocument();
    expect(dimensions).toContain('customer_segment');
  });
});
