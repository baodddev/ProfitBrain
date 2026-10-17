import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { UsersPage } from './UsersPage';

const users = [
  {
    id: 'u-admin',
    email: 'admin@profitbrain.local',
    fullName: 'Quản Trị',
    status: 'Active',
    roles: ['Admin'],
    createdAt: '2026-09-24T01:00:00Z',
  },
  {
    id: 'u2',
    email: 'lan@demo.vn',
    fullName: 'Trần Lan',
    status: 'Locked',
    roles: ['Analyst'],
    createdAt: '2026-09-24T02:00:00Z',
  },
  {
    id: 'u3',
    email: 'minh@demo.vn',
    fullName: '',
    status: 'Invited',
    roles: ['Viewer'],
    createdAt: '2026-09-24T03:00:00Z',
  },
];

describe('UsersPage', () => {
  it('hiện danh sách với trạng thái tiếng Việt', async () => {
    server.use(
      http.get(`${API}/users`, () =>
        HttpResponse.json({ items: users, page: 1, pageSize: 20, totalCount: 3 }),
      ),
      http.get(`${API}/roles`, () => HttpResponse.json([])),
    );
    renderApp(<UsersPage />);
    expect(await screen.findByText('Trần Lan')).toBeInTheDocument();
    expect(screen.getByText('Đã khóa')).toBeInTheDocument();
    expect(screen.getByText('Chờ nhận lời mời')).toBeInTheDocument();
    expect(screen.getByText('Trang 1/1 · 3 mục')).toBeInTheDocument();
  });

  it('gõ tìm kiếm → gọi API với search, về trang 1', async () => {
    const seen: string[] = [];
    server.use(
      http.get(`${API}/users`, ({ request }) => {
        seen.push(new URL(request.url).search);
        return HttpResponse.json({ items: [], page: 1, pageSize: 20, totalCount: 0 });
      }),
      http.get(`${API}/roles`, () => HttpResponse.json([])),
    );
    const { router } = renderApp(<UsersPage />, { route: '/?page=2' });
    await userEvent.type(await screen.findByLabelText('Tìm thành viên'), 'lan');
    expect(await screen.findByText('Không tìm thấy thành viên nào')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toBe('?q=lan'));
    await waitFor(() => expect(seen.at(-1)).toBe('?page=1&pageSize=20&search=lan'));
  });
});
