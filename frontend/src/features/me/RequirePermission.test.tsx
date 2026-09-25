import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { viewerMe } from '@/test/fixtures';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { Can } from './Can';
import { RequirePermission } from './RequirePermission';

describe('RequirePermission / Can', () => {
  it('Viewer vào trang cần user.manage → thông báo không có quyền', async () => {
    server.use(http.get(`${API}/me`, () => HttpResponse.json(viewerMe)));
    renderApp(<RequirePermission permission="user.manage">Trang quản trị</RequirePermission>);
    expect(await screen.findByText('Bạn không có quyền truy cập trang này')).toBeInTheDocument();
    expect(screen.queryByText('Trang quản trị')).not.toBeInTheDocument();
  });

  it('Admin thấy nội dung', async () => {
    renderApp(<RequirePermission permission="user.manage">Trang quản trị</RequirePermission>);
    expect(await screen.findByText('Trang quản trị')).toBeInTheDocument();
  });

  it('Can ẩn nút khi thiếu quyền', async () => {
    server.use(http.get(`${API}/me`, () => HttpResponse.json(viewerMe)));
    renderApp(
      <>
        <Can permission="dataset.write">
          <button>Tải file lên</button>
        </Can>
        <Can permission="dataset.read">
          <p>Xem được</p>
        </Can>
      </>,
    );
    expect(await screen.findByText('Xem được')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tải file lên' })).not.toBeInTheDocument();
  });
});
