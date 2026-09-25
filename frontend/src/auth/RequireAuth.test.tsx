import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeAuth, renderApp } from '@/test/render';
import { RequireAuth } from './RequireAuth';

describe('RequireAuth', () => {
  it('đã đăng nhập thì hiện nội dung', () => {
    renderApp(<RequireAuth>Nội dung bảo vệ</RequireAuth>, { route: '/x', path: '/x' });
    expect(screen.getByText('Nội dung bảo vệ')).toBeInTheDocument();
  });

  it('chưa đăng nhập → chuyển tới Identity kèm URL hiện tại, chỉ một lần', async () => {
    const auth = fakeAuth({ status: 'anonymous' });
    renderApp(<RequireAuth>Nội dung bảo vệ</RequireAuth>, {
      route: '/datasets/1?tab=a',
      path: '/datasets/:id',
      auth,
    });
    expect(await screen.findByText('Đang chuyển tới trang đăng nhập…')).toBeInTheDocument();
    expect(auth.signIn).toHaveBeenCalledTimes(1);
    expect(auth.signIn).toHaveBeenCalledWith('/datasets/1?tab=a');
  });

  it('không mở được trang đăng nhập (Identity tắt) → báo lỗi và cho thử lại', async () => {
    const signIn = vi.fn().mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue(undefined);
    renderApp(<RequireAuth>x</RequireAuth>, {
      route: '/x',
      path: '/x',
      auth: fakeAuth({ status: 'anonymous', signIn }),
    });
    expect(await screen.findByText('Không thể đăng nhập')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(signIn).toHaveBeenCalledTimes(2);
  });

  it('đang đăng xuất → hiện spinner đăng xuất, không gọi đăng nhập', async () => {
    const auth = fakeAuth({ status: 'signingOut' });
    renderApp(<RequireAuth>Nội dung bảo vệ</RequireAuth>, { route: '/x', path: '/x', auth });
    expect(await screen.findByText('Đang đăng xuất…')).toBeInTheDocument();
    expect(screen.queryByText('Nội dung bảo vệ')).not.toBeInTheDocument();
    expect(auth.signIn).not.toHaveBeenCalled();
  });
});
