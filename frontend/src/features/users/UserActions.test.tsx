import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import type { UserItem } from './types';
import { UserActions } from './UserActions';

const lan: UserItem = {
  id: 'u2',
  email: 'lan@demo.vn',
  fullName: 'Trần Lan',
  status: 'Active',
  roles: ['Analyst'],
  createdAt: '2026-09-24T02:00:00Z',
};
const roles = [
  { id: 'r-analyst', name: 'Analyst', description: null, isSystem: true, permissions: [] },
  { id: 'r-viewer', name: 'Viewer', description: null, isSystem: true, permissions: [] },
];

describe('UserActions', () => {
  it('không tự khóa được chính mình', () => {
    renderApp(<UserActions user={lan} currentUserId="u2" />);
    expect(screen.getByRole('button', { name: 'Khóa' })).toBeDisabled();
  });

  it('khóa sau khi xác nhận → PUT status Locked', async () => {
    let body: unknown;
    server.use(
      http.put(`${API}/users/u2/status`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<UserActions user={lan} currentUserId="u-admin" />);
    await userEvent.click(screen.getByRole('button', { name: 'Khóa' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Khóa tài khoản' }));
    expect(await screen.findByText('Đã khóa tài khoản Trần Lan')).toBeInTheDocument();
    expect(body).toEqual({ status: 'Locked' });
  });

  it('gỡ Admin cuối cùng (409) → hiện đúng thông báo của server', async () => {
    server.use(
      http.put(`${API}/users/u2/status`, () =>
        HttpResponse.json({ title: 'Tổ chức phải còn ít nhất một Admin đang hoạt động.' }, { status: 409 }),
      ),
    );
    renderApp(<UserActions user={lan} currentUserId="u-admin" />);
    await userEvent.click(screen.getByRole('button', { name: 'Khóa' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Khóa tài khoản' }));
    expect(await screen.findByText('Tổ chức phải còn ít nhất một Admin đang hoạt động.')).toBeInTheDocument();
  });

  it('gán vai trò: chọn sẵn theo tên, bỏ hết thì báo lỗi, lưu gửi roleIds', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/roles`, () => HttpResponse.json(roles)),
      http.put(`${API}/users/u2/roles`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<UserActions user={lan} currentUserId="u-admin" />);
    await userEvent.click(screen.getByRole('button', { name: 'Gán vai trò' }));
    const analyst = await screen.findByRole('checkbox', { name: 'Analyst' });
    expect(analyst).toBeChecked();
    await userEvent.click(analyst);
    await userEvent.click(screen.getByRole('button', { name: 'Lưu vai trò' }));
    expect(await screen.findByText('Phải chọn ít nhất một vai trò')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Viewer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Lưu vai trò' }));
    expect(await screen.findByText('Đã cập nhật vai trò của Trần Lan')).toBeInTheDocument();
    expect(body).toEqual({ roleIds: ['r-viewer'] });
  });
});
