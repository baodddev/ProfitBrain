import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { ImportVersionPage } from './ImportVersionPage';
import type { DatasetVersion } from './types';

vi.mock('./polling', () => ({ VERSION_POLL_MS: 30 }));

const base: DatasetVersion = {
  id: 'v1',
  datasetId: 'd1',
  status: 'Pending',
  originalFileName: 'doanh-thu.csv',
  fileSize: 2048,
  format: 'Csv',
  rowCount: null,
  isCurrent: false,
  errorReport: null,
  detectedColumns: null,
  mapping: null,
  createdAt: '2026-09-25T02:00:00Z',
  startedAt: null,
  completedAt: null,
};
const route = { route: '/datasets/d1/versions/v1', path: '/datasets/:id/versions/:versionId' };

function serveSequence(...versions: Partial<DatasetVersion>[]) {
  let i = 0;
  const counter = { calls: 0 };
  server.use(
    http.get(`${API}/datasets/d1/versions/v1`, () => {
      counter.calls++;
      return HttpResponse.json({ ...base, ...versions[Math.min(i++, versions.length - 1)] });
    }),
  );
  return counter;
}

describe('ImportVersionPage', () => {
  it('poll tới Ready rồi dừng', async () => {
    const counter = serveSequence(
      { status: 'Analyzing' },
      { status: 'Importing' },
      { status: 'Ready', rowCount: 1500, isCurrent: true },
    );
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByText('Đang phân tích file…')).toBeInTheDocument();
    expect(await screen.findByText('Đã nhập 1.500 dòng')).toBeInTheDocument();
    const calls = counter.calls;
    await new Promise((r) => setTimeout(r, 150));
    expect(counter.calls).toBe(calls);
  });

  it('Failed có lỗi từng dòng: hiện bảng lỗi và tổng số lỗi', async () => {
    serveSequence({
      status: 'Failed',
      errorReport: {
        totalErrors: 1200,
        message: null,
        errors: [{ row: 5, column: 'Doanh thu', value: 'abc', message: 'Không phải số' }],
      },
    });
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByText('Không phải số')).toBeInTheDocument();
    expect(screen.getByText('Hiển thị 1/1.200 lỗi đầu tiên. Sửa file rồi tải lên lại.')).toBeInTheDocument();
    expect(screen.getByText(/Dữ liệu đang dùng không thay đổi/)).toBeInTheDocument();
  });

  it('AwaitingMapping → hiện form ghép cột', async () => {
    server.use(
      http.get(`${API}/datasets/fields`, () =>
        HttpResponse.json([{ key: 'txn_date', type: 'Date', required: true, label: 'Ngày giao dịch' }]),
      ),
    );
    serveSequence({
      status: 'AwaitingMapping',
      detectedColumns: {
        headers: ['Ngày'],
        suggestedMapping: { culture: 'vi-VN', dateFormat: null, columns: {}, extraColumns: [] },
        sampleRows: [],
      },
    });
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByRole('button', { name: 'Xác nhận và nhập dữ liệu' })).toBeInTheDocument();
  });

  it('Failed lỗi cấp file: hiện message', async () => {
    serveSequence({
      status: 'Failed',
      errorReport: { totalErrors: 0, message: 'File không có dòng tiêu đề', errors: [] },
    });
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByText('File không có dòng tiêu đề')).toBeInTheDocument();
  });

  it('404 (dataset bị xóa ở tab khác) → báo không tìm thấy, không poll tiếp', async () => {
    const counter = { calls: 0 };
    server.use(
      http.get(`${API}/datasets/d1/versions/v1`, () => {
        counter.calls++;
        return HttpResponse.json({ title: "Không tìm thấy dataset 'd1'." }, { status: 404 });
      }),
    );
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByText("Không tìm thấy dataset 'd1'.")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 150));
    expect(counter.calls).toBe(1);
  });

  it('lọc bảng lỗi theo cột khi có nhiều cột bị lỗi', async () => {
    serveSequence({
      status: 'Failed',
      errorReport: {
        totalErrors: 2,
        message: null,
        errors: [
          { row: 2, column: 'Doanh thu', value: 'abc', message: 'Doanh thu không hợp lệ' },
          { row: 3, column: 'Ngày', value: '99/99', message: 'Ngày không hợp lệ' },
        ],
      },
    });
    renderApp(<ImportVersionPage />, route);
    expect(await screen.findByText('Doanh thu không hợp lệ')).toBeInTheDocument();
    expect(screen.getByText('Ngày không hợp lệ')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Lọc theo cột lỗi'), 'Ngày');
    expect(screen.getByText('Ngày không hợp lệ')).toBeInTheDocument();
    expect(screen.queryByText('Doanh thu không hợp lệ')).not.toBeInTheDocument();
  });
});
