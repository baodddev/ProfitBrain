import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { RoleFormPage } from './RoleFormPage';

const permissions = [
  { code: 'dataset.read', description: 'Xem dữ liệu' },
  { code: 'dataset.write', description: 'Upload, sửa, xóa dữ liệu' },
  { code: 'kpi.read', description: 'Xem KPI' },
];

describe('RoleFormPage', () => {
  it('tạo vai trò mới rồi quay về danh sách', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/permissions`, () => HttpResponse.json(permissions)),
      http.post(`${API}/roles`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { id: 'r9', name: 'Kế toán', description: null, isSystem: false, permissions: ['dataset.read'] },
          { status: 201 },
        );
      }),
    );
    renderApp(<RoleFormPage />, { route: '/admin/roles/new', path: '/admin/roles/new' });
    await userEvent.type(await screen.findByLabelText('Tên vai trò'), 'Kế toán');
    await userEvent.click(screen.getByRole('checkbox', { name: /Xem dữ liệu/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Tạo vai trò' }));
    expect(await screen.findByText('Đang ở: /admin/roles')).toBeInTheDocument();
    expect(body).toEqual({ name: 'Kế toán', description: null, permissions: ['dataset.read'] });
  });

  it('trùng tên (409) → lỗi dưới ô tên', async () => {
    server.use(
      http.get(`${API}/permissions`, () => HttpResponse.json(permissions)),
      http.post(`${API}/roles`, () =>
        HttpResponse.json({ title: "Vai trò 'Kế toán' đã tồn tại." }, { status: 409 }),
      ),
    );
    renderApp(<RoleFormPage />, { route: '/admin/roles/new', path: '/admin/roles/new' });
    await userEvent.type(await screen.findByLabelText('Tên vai trò'), 'Kế toán');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo vai trò' }));
    expect(await screen.findByText("Vai trò 'Kế toán' đã tồn tại.")).toBeInTheDocument();
  });

  it('vai trò hệ thống chỉ xem, không có nút lưu', async () => {
    server.use(
      http.get(`${API}/permissions`, () => HttpResponse.json(permissions)),
      http.get(`${API}/roles/r-viewer`, () =>
        HttpResponse.json({
          id: 'r-viewer',
          name: 'Viewer',
          description: 'Chỉ xem',
          isSystem: true,
          permissions: ['dataset.read', 'kpi.read'],
        }),
      ),
    );
    renderApp(<RoleFormPage />, { route: '/admin/roles/r-viewer', path: '/admin/roles/:id' });
    expect(await screen.findByText('Vai trò hệ thống không sửa được.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Xem dữ liệu/ })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Xem dữ liệu/ })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument();
  });

  it('tên 1 ký tự bị chặn ở client (backend yêu cầu 2–100)', async () => {
    server.use(http.get(`${API}/permissions`, () => HttpResponse.json(permissions)));
    renderApp(<RoleFormPage />, { route: '/admin/roles/new', path: '/admin/roles/new' });
    await userEvent.type(await screen.findByLabelText('Tên vai trò'), 'A');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo vai trò' }));
    expect(await screen.findByText('Tên vai trò dài 2–100 ký tự')).toBeInTheDocument();
  });

  it('chọn và bỏ chọn toàn bộ quyền trong một nhóm', async () => {
    server.use(http.get(`${API}/permissions`, () => HttpResponse.json(permissions)));
    renderApp(<RoleFormPage />, { route: '/admin/roles/new', path: '/admin/roles/new' });
    await userEvent.click(await screen.findByRole('button', { name: 'Chọn nhóm Dữ liệu' }));
    expect(screen.getByRole('checkbox', { name: /Xem dữ liệu/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Upload, sửa, xóa dữ liệu/ })).toBeChecked();
    expect(screen.getByText('Đã chọn 2/3 quyền.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Bỏ chọn nhóm Dữ liệu' }));
    expect(screen.getByRole('checkbox', { name: /Xem dữ liệu/ })).not.toBeChecked();
    expect(screen.getByText('Đã chọn 0/3 quyền.')).toBeInTheDocument();
  });
});
