import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { AppShell } from './AppShell';

const routes = [{ path: '/', element: <AppShell />, children: [{ index: true, element: <p>Trang con</p> }] }];

describe('AppShell', () => {
  it('hiện tên tổ chức, tên người dùng và nội dung trang con', async () => {
    renderApp(null, { routes });
    expect(await screen.findByText('Demo Company')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quản Trị' })).toHaveAttribute('href', '/me/profile');
    expect(screen.getByText('Trang con')).toBeInTheDocument();
  });

  it('bấm Đăng xuất gọi signOut', async () => {
    const { auth } = renderApp(null, { routes });
    await userEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
    expect(auth.signOut).toHaveBeenCalledOnce();
  });

  it('/me lỗi → màn hình lỗi, bấm Thử lại thì tải lại', async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/me`, () => {
        calls++;
        return calls === 1
          ? HttpResponse.json({ title: 'Lỗi hệ thống', traceId: '00-x' }, { status: 500 })
          : HttpResponse.json({ ...viewerMe, permissions: [] });
      }),
    );
    renderApp(null, { routes });
    expect(await screen.findByText('Lỗi hệ thống (mã tra cứu: 00-x).')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Demo Company')).toBeInTheDocument();
  });

  it('có link chuyển tới nội dung chính và đóng menu mobile bằng phím Escape', async () => {
    renderApp(null, { routes });
    expect(await screen.findByRole('link', { name: 'Chuyển tới nội dung chính' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    const openBtn = screen.getByRole('button', { name: 'Mở menu' });
    await userEvent.click(openBtn);
    expect(screen.getByRole('button', { name: 'Đóng menu' })).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Mở menu' })).toHaveAttribute('aria-expanded', 'false');
  });
});
