import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { analystMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { ProfilePage } from './ProfilePage';

describe('ProfilePage', () => {
  it('lưu họ tên đã trim và báo thành công', async () => {
    let body: unknown;
    server.use(
      http.put(`${API}/me/profile`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<ProfilePage />);
    const input = await screen.findByLabelText('Họ tên');
    expect(screen.getByText('admin@profitbrain.local')).toBeInTheDocument();
    await userEvent.clear(input);
    await userEvent.type(input, '  Nguyễn Văn A  ');
    await userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Đã lưu hồ sơ')).toBeInTheDocument();
    expect(body).toEqual({ fullName: 'Nguyễn Văn A' });
  });

  it('họ tên rỗng bị chặn ở client', async () => {
    renderApp(<ProfilePage />);
    await userEvent.clear(await screen.findByLabelText('Họ tên'));
    await userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Họ tên không được để trống')).toBeInTheDocument();
  });

  it('đếm quyền được cấp và đánh dấu quyền không có', async () => {
    server.use(http.get(`${API}/me`, () => HttpResponse.json(analystMe)));
    renderApp(<ProfilePage />);
    expect(await screen.findByText('8/11')).toBeInTheDocument();
    expect(screen.getByText(/Quản lý tổ chức/)).toHaveTextContent('Quản lý tổ chức — không được cấp');
    expect(screen.getByText(/Xem dataset/)).toHaveTextContent('Xem dataset — được cấp');
  });
});
