import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { MappingForm } from './MappingForm';
import type { DatasetVersion } from './types';

const fields = [
  { key: 'txn_date', type: 'Date', required: true, label: 'Ngày giao dịch' },
  { key: 'revenue', type: 'Decimal', required: true, label: 'Doanh thu' },
  { key: 'region', type: 'Text', required: false, label: 'Khu vực' },
];
const version: DatasetVersion = {
  id: 'v1',
  datasetId: 'd1',
  status: 'AwaitingMapping',
  originalFileName: 'a.csv',
  fileSize: 10,
  format: 'Csv',
  rowCount: null,
  isCurrent: false,
  errorReport: null,
  mapping: null,
  createdAt: '2026-09-25T02:00:00Z',
  startedAt: null,
  completedAt: null,
  detectedColumns: {
    headers: ['Ngày', 'Tiền', 'Vùng'],
    suggestedMapping: { culture: 'vi-VN', dateFormat: null, columns: { txn_date: 'Ngày' }, extraColumns: [] },
    sampleRows: [['05/03/2026', '1.500.000', 'Bắc']],
  },
};
const submitName = 'Xác nhận và nhập dữ liệu';

describe('MappingForm', () => {
  it('thiếu Doanh thu thì chặn; chọn đủ thì gửi schema đúng', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/datasets/fields`, () => HttpResponse.json(fields)),
      http.post(`${API}/datasets/d1/versions/v1/mapping`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );
    renderApp(<MappingForm datasetId="d1" version={version} />);
    const submit = await screen.findByRole('button', { name: submitName });
    expect(screen.getByLabelText('Ngày giao dịch')).toHaveValue('Ngày');
    await userEvent.click(submit);
    expect(await screen.findByText("Bắt buộc chọn cột cho 'Doanh thu'")).toBeInTheDocument();
    expect(body).toBeUndefined();

    await userEvent.selectOptions(screen.getByLabelText('Doanh thu'), 'Tiền');
    // Giá trị mẫu của cột vừa chọn hiện cạnh trường (bảng dữ liệu mẫu bên dưới cũng có giá trị này).
    expect(within(screen.getByTestId('field-revenue')).getByText('1.500.000')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Vùng' }));
    await userEvent.click(submit);
    expect(await screen.findByText('Đã xác nhận ghép cột, đang nhập dữ liệu…')).toBeInTheDocument();
    expect(body).toEqual({
      culture: 'vi-VN',
      dateFormat: null,
      columns: { txn_date: 'Ngày', revenue: 'Tiền' },
      extraColumns: ['Vùng'],
    });
  });

  it('lỗi 400 của server hiện dưới đúng trường', async () => {
    server.use(
      http.get(`${API}/datasets/fields`, () => HttpResponse.json(fields)),
      http.post(`${API}/datasets/d1/versions/v1/mapping`, () =>
        HttpResponse.json(
          { title: 'Dữ liệu không hợp lệ', errors: { 'columns.revenue': ["File không có cột 'Tiền'"] } },
          { status: 400 },
        ),
      ),
    );
    renderApp(<MappingForm datasetId="d1" version={version} />);
    await userEvent.selectOptions(await screen.findByLabelText('Doanh thu'), 'Tiền');
    await userEvent.click(screen.getByRole('button', { name: submitName }));
    expect(await screen.findByText("File không có cột 'Tiền'")).toBeInTheDocument();
  });

  it('lỗi 400 không thuộc trường nào hiện thành thông báo chung', async () => {
    server.use(
      http.get(`${API}/datasets/fields`, () => HttpResponse.json(fields)),
      http.post(`${API}/datasets/d1/versions/v1/mapping`, () =>
        HttpResponse.json(
          { title: 'Dữ liệu không hợp lệ', errors: { columns: ["Cột 'Tiền' được chọn nhiều lần"] } },
          { status: 400 },
        ),
      ),
    );
    renderApp(<MappingForm datasetId="d1" version={version} />);
    await userEvent.selectOptions(await screen.findByLabelText('Doanh thu'), 'Tiền');
    await userEvent.click(screen.getByRole('button', { name: submitName }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Cột 'Tiền' được chọn nhiều lần");
  });

  it('Viewer không có dataset.write → chỉ thấy thông báo chờ', async () => {
    server.use(
      http.get(`${API}/me`, () => HttpResponse.json(viewerMe)),
      http.get(`${API}/datasets/fields`, () => HttpResponse.json(fields)),
    );
    renderApp(<MappingForm datasetId="d1" version={version} />);
    expect(
      await screen.findByText('File đang chờ người có quyền ghi dữ liệu xác nhận ghép cột.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: submitName })).not.toBeInTheDocument();
  });
});
