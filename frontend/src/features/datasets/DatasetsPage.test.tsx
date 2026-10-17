import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { DatasetsPage } from './DatasetsPage';

const items = [
  {
    id: 'd1',
    name: 'Doanh thu 2026',
    description: null,
    currentVersionId: 'v1',
    rowCount: 125000,
    minDate: '2026-01-01',
    maxDate: '2026-06-30',
    lastImportedAt: '2026-09-25T02:05:00Z',
    createdAt: '2026-09-24T01:00:00Z',
  },
  {
    id: 'd2',
    name: 'Chưa có dữ liệu',
    description: 'Mới tạo',
    currentVersionId: null,
    rowCount: null,
    minDate: null,
    maxDate: null,
    lastImportedAt: null,
    createdAt: '2026-09-24T01:00:00Z',
  },
];
const paged = (list: unknown[]) => ({ items: list, page: 1, pageSize: 20, totalCount: list.length });

describe('DatasetsPage', () => {
  it('hiện số dòng, khoảng ngày và link chi tiết', async () => {
    server.use(http.get(`${API}/datasets`, () => HttpResponse.json(paged(items))));
    renderApp(<DatasetsPage />);
    expect(await screen.findByRole('link', { name: 'Doanh thu 2026' })).toHaveAttribute(
      'href',
      '/datasets/d1',
    );
    expect(screen.getByText('125.000')).toBeInTheDocument();
    expect(screen.getByText('01/01/2026 – 30/06/2026')).toBeInTheDocument();
    expect(screen.getByText('Chưa nhập')).toBeInTheDocument();
  });

  it('tìm kiếm gửi ?search= lên API', async () => {
    const searches: (string | null)[] = [];
    server.use(
      http.get(`${API}/datasets`, ({ request }) => {
        const q = new URL(request.url).searchParams.get('search');
        searches.push(q);
        return HttpResponse.json(paged(q ? [items[0]] : items));
      }),
    );
    renderApp(<DatasetsPage />);
    await screen.findByRole('link', { name: 'Chưa có dữ liệu' });
    await userEvent.type(screen.getByLabelText('Tìm dataset'), 'Doanh');
    expect(await screen.findByRole('link', { name: 'Doanh thu 2026' })).toBeInTheDocument();
    await waitFor(() => expect(searches).toContain('Doanh'));
  });

  it('danh sách rỗng: Admin thấy nút tạo, Viewer thì không', async () => {
    server.use(http.get(`${API}/datasets`, () => HttpResponse.json(paged([]))));
    const { unmount } = renderApp(<DatasetsPage />);
    expect(await screen.findByText('Chưa có dataset nào')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Tạo dataset' }).length).toBeGreaterThan(0);
    unmount();

    server.use(http.get(`${API}/me`, () => HttpResponse.json(viewerMe)));
    renderApp(<DatasetsPage />);
    expect(await screen.findByText('Chưa có dataset nào')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo dataset' })).not.toBeInTheDocument();
  });
});
