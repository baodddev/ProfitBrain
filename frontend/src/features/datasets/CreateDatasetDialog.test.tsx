import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { CreateDatasetDialog } from './CreateDatasetDialog';

describe('CreateDatasetDialog', () => {
  it('tạo xong chuyển tới trang chi tiết', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/datasets`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          {
            id: 'd9',
            name: 'Bán lẻ',
            description: null,
            sourceType: 'Upload',
            schema: null,
            currentVersionId: null,
            createdAt: '2026-09-25T00:00:00Z',
            updatedAt: '2026-09-25T00:00:00Z',
          },
          { status: 201 },
        );
      }),
    );
    renderApp(<CreateDatasetDialog open onOpenChange={() => {}} />);
    await userEvent.type(screen.getByLabelText('Tên dataset'), ' Bán lẻ ');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo' }));
    expect(await screen.findByText('Đang ở: /datasets/d9')).toBeInTheDocument();
    expect(body).toEqual({ name: 'Bán lẻ', description: null });
  });

  it('trùng tên (409) → lỗi dưới ô tên', async () => {
    server.use(
      http.post(`${API}/datasets`, () =>
        HttpResponse.json({ title: 'Đã có dataset tên này.' }, { status: 409 }),
      ),
    );
    renderApp(<CreateDatasetDialog open onOpenChange={() => {}} />);
    await userEvent.type(screen.getByLabelText('Tên dataset'), 'Bán lẻ');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo' }));
    expect(await screen.findByText('Đã có dataset tên này.')).toBeInTheDocument();
  });

  it('tên trống → lỗi, không gọi API', async () => {
    let called = false;
    server.use(
      http.post(`${API}/datasets`, () => {
        called = true;
        return HttpResponse.json({});
      }),
    );
    renderApp(<CreateDatasetDialog open onOpenChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Tạo' }));
    expect(await screen.findByText('Tên dataset không được để trống')).toBeInTheDocument();
    expect(called).toBe(false);
  });
});
