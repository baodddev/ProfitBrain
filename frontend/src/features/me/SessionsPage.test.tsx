import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { SessionsPage } from './SessionsPage';

describe('SessionsPage', () => {
  it('liệt kê phiên và thu hồi sau khi xác nhận (id được encode)', async () => {
    let sessions = [
      { id: 'a/1', client: 'profitbrain-spa', createdAt: '2026-09-25T02:05:00Z' },
      { id: 'b', client: 'profitbrain-spa', createdAt: '2026-09-24T02:05:00Z' },
    ];
    let deleted: string | undefined;
    server.use(
      http.get(`${API}/me/sessions`, () => HttpResponse.json(sessions)),
      http.delete(`${API}/me/sessions/:id`, ({ params }) => {
        deleted = params.id as string;
        sessions = sessions.filter((s) => s.id !== deleted);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<SessionsPage />);
    const row = (await screen.findByText('25/09/2026 09:05')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Thu hồi' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Thu hồi' }));
    expect(await screen.findByText('Đã thu hồi phiên đăng nhập')).toBeInTheDocument();
    expect(deleted).toBe('a/1');
    expect(screen.queryByText('25/09/2026 09:05')).not.toBeInTheDocument();
  });
});
