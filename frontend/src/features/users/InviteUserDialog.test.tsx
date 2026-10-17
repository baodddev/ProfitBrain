import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { InviteUserDialog } from './InviteUserDialog';

const roles = [
  { id: 'r-admin', name: 'Admin', description: null, isSystem: true, permissions: [] },
  { id: 'r-viewer', name: 'Viewer', description: null, isSystem: true, permissions: [] },
];

describe('InviteUserDialog', () => {
  it('gửi lời mời với vai trò mặc định Viewer và báo hạn lời mời', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/roles`, () => HttpResponse.json(roles)),
      http.post(`${API}/users/invitations`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { id: 'i1', email: 'moi@demo.vn', roleId: 'r-viewer', expiresAt: '2026-09-28T02:00:00Z' },
          { status: 201 },
        );
      }),
    );
    const onOpenChange = vi.fn();
    renderApp(<InviteUserDialog open onOpenChange={onOpenChange} />);
    await userEvent.type(screen.getByLabelText('Email'), 'moi@demo.vn');
    await screen.findByRole('option', { name: 'Viewer' });
    await userEvent.click(screen.getByRole('button', { name: 'Gửi lời mời' }));
    expect(await screen.findByText(/Đã gửi lời mời tới moi@demo.vn/)).toBeInTheDocument();
    expect(screen.getByText(/28\/09\/2026 09:00/)).toBeInTheDocument();
    expect(body).toEqual({ email: 'moi@demo.vn', roleId: 'r-viewer' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('email đã có tài khoản (409) → lỗi hiện dưới ô email', async () => {
    server.use(
      http.get(`${API}/roles`, () => HttpResponse.json(roles)),
      http.post(`${API}/users/invitations`, () =>
        HttpResponse.json({ title: 'Email này đã có tài khoản.', status: 409 }, { status: 409 }),
      ),
    );
    renderApp(<InviteUserDialog open onOpenChange={() => {}} />);
    await userEvent.type(screen.getByLabelText('Email'), 'admin@profitbrain.local');
    await screen.findByRole('option', { name: 'Viewer' });
    await userEvent.click(screen.getByRole('button', { name: 'Gửi lời mời' }));
    expect(await screen.findByText('Email này đã có tài khoản.')).toBeInTheDocument();
  });

  it('email sai định dạng bị chặn ở client', async () => {
    server.use(http.get(`${API}/roles`, () => HttpResponse.json(roles)));
    renderApp(<InviteUserDialog open onOpenChange={() => {}} />);
    await userEvent.type(screen.getByLabelText('Email'), 'khong-phai-email');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi lời mời' }));
    expect(await screen.findByText('Email không hợp lệ')).toBeInTheDocument();
  });
});
