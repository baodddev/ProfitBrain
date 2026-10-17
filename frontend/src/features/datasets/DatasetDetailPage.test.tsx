import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { DatasetDetailPage } from './DatasetDetailPage';

const dataset = {
  id: 'd1',
  name: 'Doanh thu 2026',
  description: null,
  sourceType: 'Upload',
  schema: null,
  currentVersionId: 'v1',
  createdAt: '2026-09-24T00:00:00Z',
  updatedAt: '2026-09-25T00:00:00Z',
};
const versions = {
  items: [
    {
      id: 'v2',
      status: 'AwaitingMapping',
      originalFileName: 'moi.csv',
      fileSize: 1024,
      format: 'Csv',
      rowCount: null,
      isCurrent: false,
      createdAt: '2026-09-25T03:00:00Z',
      completedAt: null,
    },
    {
      id: 'v1',
      status: 'Ready',
      originalFileName: 'cu.csv',
      fileSize: 2048,
      format: 'Csv',
      rowCount: 2,
      isCurrent: true,
      createdAt: '2026-09-24T03:00:00Z',
      completedAt: '2026-09-24T03:01:00Z',
    },
  ],
  page: 1,
  pageSize: 10,
  totalCount: 2,
};
const preview = {
  versionId: 'v1',
  rows: [
    {
      txnDate: '2026-03-05',
      revenue: 1500000,
      productCode: null,
      productName: null,
      category: null,
      region: null,
      channel: null,
      customerSegment: null,
      quantity: null,
      cost: null,
      discount: null,
      extra: null,
    },
  ],
};
const route = { route: '/datasets/d1', path: '/datasets/:id' };

function serveAll() {
  server.use(
    http.get(`${API}/datasets/d1`, () => HttpResponse.json(dataset)),
    http.get(`${API}/datasets/d1/versions`, () => HttpResponse.json(versions)),
    http.get(`${API}/datasets/d1/preview`, () => HttpResponse.json(preview)),
  );
}

describe('DatasetDetailPage', () => {
  it('hiện tên, nhắc version đang chờ ghép cột, lịch sử và xem trước', async () => {
    serveAll();
    renderApp(<DatasetDetailPage />, route);
    expect(await screen.findByRole('heading', { name: 'Doanh thu 2026' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Tiếp tục ghép cột cho moi.csv' })).toHaveAttribute(
      'href',
      '/datasets/d1/versions/v2',
    );
    expect(screen.getByText('Đang dùng')).toBeInTheDocument();
    expect(await screen.findByText('1.500.000')).toBeInTheDocument();
  });

  it('xóa sau khi xác nhận → về danh sách', async () => {
    serveAll();
    server.use(http.delete(`${API}/datasets/d1`, () => new HttpResponse(null, { status: 204 })));
    renderApp(<DatasetDetailPage />, route);
    await userEvent.click(await screen.findByRole('button', { name: 'Xóa dataset' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xóa' }));
    expect(await screen.findByText('Đang ở: /datasets')).toBeInTheDocument();
  });

  it('Viewer không thấy upload và nút xóa', async () => {
    serveAll();
    server.use(http.get(`${API}/me`, () => HttpResponse.json(viewerMe)));
    renderApp(<DatasetDetailPage />, route);
    await screen.findByRole('heading', { name: 'Doanh thu 2026' });
    await screen.findByText('1.500.000');
    expect(screen.queryByLabelText('Chọn file')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa dataset' })).not.toBeInTheDocument();
  });

  it('dataset không tồn tại (404)', async () => {
    server.use(
      http.get(`${API}/datasets/d1`, () =>
        HttpResponse.json({ title: "Không tìm thấy dataset 'd1'." }, { status: 404 }),
      ),
      http.get(`${API}/datasets/d1/versions`, () => HttpResponse.json({ title: 'x' }, { status: 404 })),
      http.get(`${API}/datasets/d1/preview`, () => HttpResponse.json({ title: 'x' }, { status: 404 })),
    );
    renderApp(<DatasetDetailPage />, route);
    expect(await screen.findByText("Không tìm thấy dataset 'd1'.")).toBeInTheDocument();
  });
});
