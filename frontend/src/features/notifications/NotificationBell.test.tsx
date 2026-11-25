import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { NotificationBell } from './NotificationBell';

const item = (over: Record<string, unknown>) => ({
  id: 'n1',
  type: 'report.completed',
  title: 'Báo cáo đã sẵn sàng',
  body: 'Báo cáo Bán lẻ đã tạo xong.',
  link: '/reports/r1',
  createdAt: '2025-03-01T08:00:00Z',
  readAt: null,
  ...over,
});

function mockList(items: unknown[]) {
  let calls = 0;
  server.use(
    http.get(`${API}/notifications`, ({ request }) => {
      calls++;
      expect(new URL(request.url).searchParams.get('unread')).toBe('true');
      return HttpResponse.json({ items, unreadCount: items.length });
    }),
  );
  return { calls: () => calls };
}

afterEach(() => vi.useRealTimers());

describe('NotificationBell', () => {
  it('shows unread count', async () => {
    mockList([item({}), item({ id: 'n2' })]);
    renderApp(<NotificationBell />);
    expect(await screen.findByRole('button', { name: 'Thông báo, 2 chưa đọc' })).toBeInTheDocument();
  });

  it('opens list and navigates on click', async () => {
    mockList([item({})]);
    let marked = '';
    server.use(
      http.put(`${API}/notifications/:id/read`, ({ params }) => {
        marked = String(params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<NotificationBell />);
    await userEvent.click(await screen.findByRole('button', { name: 'Thông báo, 1 chưa đọc' }));
    expect(screen.getByText('Báo cáo Bán lẻ đã tạo xong.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Báo cáo đã sẵn sàng/ }));
    expect(await screen.findByText('Đang ở: /reports/r1')).toBeInTheDocument();
    await waitFor(() => expect(marked).toBe('n1'));
  });

  it('read all', async () => {
    mockList([item({})]);
    let readAll = false;
    server.use(
      http.post(`${API}/notifications/read-all`, () => {
        readAll = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<NotificationBell />);
    await userEvent.click(await screen.findByRole('button', { name: 'Thông báo, 1 chưa đọc' }));
    await userEvent.click(screen.getByRole('button', { name: 'Đánh dấu đã đọc hết' }));
    await waitFor(() => expect(readAll).toBe(true));
  });

  it('empty list', async () => {
    mockList([]);
    renderApp(<NotificationBell />);
    await userEvent.click(await screen.findByRole('button', { name: 'Thông báo' }));
    expect(screen.getByText('Không có thông báo mới')).toBeInTheDocument();
  });

  it('polls every 30 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const list = mockList([]);
    renderApp(<NotificationBell />);
    await waitFor(() => expect(list.calls()).toBe(1));
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    await waitFor(() => expect(list.calls()).toBe(2));
  });

  it('switches to recent tab to view read notifications', async () => {
    server.use(
      http.get(`${API}/notifications`, ({ request }) => {
        const unread = new URL(request.url).searchParams.get('unread');
        return HttpResponse.json(
          unread === 'true'
            ? { items: [], unreadCount: 0 }
            : {
                items: [item({ id: 'n-read', title: 'Đã đọc hôm qua', readAt: '2025-03-01T09:00:00Z' })],
                unreadCount: 0,
              },
        );
      }),
    );
    renderApp(<NotificationBell />);
    await userEvent.click(await screen.findByRole('button', { name: 'Thông báo' }));
    expect(screen.getByText('Không có thông báo mới')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Gần đây' }));
    expect(await screen.findByText('Đã đọc hôm qua')).toBeInTheDocument();
  });
});
