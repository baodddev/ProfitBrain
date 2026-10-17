import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { RolesPage } from './RolesPage';

describe('RolesPage', () => {
  it('liệt kê vai trò, đánh dấu vai trò hệ thống, đếm permission', async () => {
    server.use(
      http.get(`${API}/roles`, () =>
        HttpResponse.json([
          { id: 'r-admin', name: 'Admin', description: null, isSystem: true, permissions: ['a', 'b', 'c'] },
          {
            id: 'r9',
            name: 'Kế toán',
            description: 'Xem số liệu',
            isSystem: false,
            permissions: ['dataset.read'],
          },
        ]),
      ),
    );
    renderApp(<RolesPage />);
    expect(await screen.findByRole('link', { name: 'Kế toán' })).toHaveAttribute('href', '/admin/roles/r9');
    expect(screen.getByText('Hệ thống')).toBeInTheDocument();
    expect(screen.getByText('3 quyền')).toBeInTheDocument();
  });
});
