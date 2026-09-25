import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeAuth, renderApp } from '@/test/render';
import { CallbackPage } from './CallbackPage';

describe('CallbackPage', () => {
  it('đổi code xong thì quay về returnTo', async () => {
    const auth = fakeAuth({ completeSignin: vi.fn(async () => '/datasets') });
    renderApp(<CallbackPage />, { route: '/callback?code=c&state=s', path: '/callback', auth });
    expect(await screen.findByText('Đang ở: /datasets')).toBeInTheDocument();
  });

  it('Identity trả access_denied → báo lỗi, nút đăng nhập lại', async () => {
    const auth = fakeAuth({
      completeSignin: vi.fn(async () => {
        throw Object.assign(new Error('access_denied'), { error: 'access_denied' });
      }),
    });
    renderApp(<CallbackPage />, { route: '/callback?error=access_denied', path: '/callback', auth });
    expect(await screen.findByText(/Tài khoản không được phép đăng nhập/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập lại' }));
    expect(auth.signIn).toHaveBeenCalledWith('/');
  });

  it('state không khớp (mở callback cũ / tab khác) → thông báo dễ hiểu', async () => {
    const auth = fakeAuth({
      completeSignin: vi.fn(async () => {
        throw new Error('No matching state found in storage');
      }),
    });
    renderApp(<CallbackPage />, { route: '/callback?code=c&state=old', path: '/callback', auth });
    expect(await screen.findByText(/Phiên đăng nhập đã hết hạn hoặc được mở ở tab khác/)).toBeInTheDocument();
  });

  it('lỗi mạng khi đổi code → báo không kết nối được máy chủ xác thực', async () => {
    const auth = fakeAuth({
      completeSignin: vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    });
    renderApp(<CallbackPage />, { route: '/callback?code=c&state=s', path: '/callback', auth });
    expect(
      await screen.findByText('Không kết nối được máy chủ xác thực. Kiểm tra mạng và thử lại.'),
    ).toBeInTheDocument();
  });
});
