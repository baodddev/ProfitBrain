import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { AuditLogsPage } from './AuditLogsPage';

const query = {
  id: 'a1',
  userId: 'u1',
  userEmail: 'lan@demo.vn',
  action: 'analysis.query',
  entityType: 'analysis_message',
  entityId: 'm1',
  metadata: {
    session_id: 's1',
    dataset_ids: ['d1'],
    question: 'Doanh thu tháng 9?',
    sql: ['SELECT sum(revenue) FROM current_sales'],
  },
  createdAt: '2026-10-17T03:00:00Z',
};

const page = (items: unknown[], totalCount = items.length) =>
  HttpResponse.json({ items, page: 1, pageSize: 20, totalCount });

describe('AuditLogsPage', () => {
  it('hiện câu hỏi, người hỏi và SQL', async () => {
    server.use(http.get(`${API}/audit-logs`, () => page([query])));
    renderApp(<AuditLogsPage />);
    expect(await screen.findByText('Doanh thu tháng 9?')).toBeInTheDocument();
    expect(screen.getAllByText('Hỏi AI').length).toBeGreaterThan(0);
    expect(screen.getByText('lan@demo.vn')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Xem SQL'));
    expect(screen.getByText('SELECT sum(revenue) FROM current_sales')).toBeVisible();
  });

  it('user đã xoá và metadata thiếu → không crash', async () => {
    server.use(
      http.get(`${API}/audit-logs`, () =>
        page([{ ...query, userId: null, userEmail: null, action: 'dataset.delete', metadata: {} }]),
      ),
    );
    renderApp(<AuditLogsPage />);
    expect(await screen.findByText('Người dùng đã xoá')).toBeInTheDocument();
    expect(screen.getByText('dataset.delete')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('Xem SQL')).not.toBeInTheDocument();
  });

  it('phân trang trên URL', async () => {
    const seen: string[] = [];
    server.use(
      http.get(`${API}/audit-logs`, ({ request }) => {
        seen.push(new URL(request.url).searchParams.get('page') ?? '');
        return page([query], 25);
      }),
    );
    renderApp(<AuditLogsPage />);
    expect(await screen.findByText('Trang 1/2 · 25 mục')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sau' }));
    await waitFor(() => expect(seen).toContain('2'));
  });

  it('chưa có bản ghi → EmptyState', async () => {
    server.use(http.get(`${API}/audit-logs`, () => page([])));
    renderApp(<AuditLogsPage />);
    expect(await screen.findByText('Chưa có hoạt động nào')).toBeInTheDocument();
  });

  it('lọc theo hoạt động gửi ?action= lên API', async () => {
    const actions: (string | null)[] = [];
    server.use(
      http.get(`${API}/audit-logs`, ({ request }) => {
        actions.push(new URL(request.url).searchParams.get('action'));
        return page([query]);
      }),
    );
    renderApp(<AuditLogsPage />);
    await screen.findByText('Doanh thu tháng 9?');
    await userEvent.selectOptions(screen.getByLabelText('Lọc theo hoạt động'), 'analysis.query');
    await waitFor(() => expect(actions).toContain('analysis.query'));
  });
});
