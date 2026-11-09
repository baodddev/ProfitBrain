import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { AnalysisPage } from './AnalysisPage';

const PATH = '/analysis/:sessionId?';
const enc = new TextEncoder();

const dataset = {
  id: 'd1',
  name: 'Bán lẻ 2025',
  currentVersionId: 'v1',
  minDate: '2025-01-01',
  maxDate: '2025-12-31',
};
const session = {
  id: 's1',
  title: 'Phân tích Bán lẻ 2025',
  datasetIds: ['d1'],
  createdAt: '2025-03-01T00:00:00Z',
  lastActivityAt: '2025-03-01T00:00:00Z',
};
const paged = (items: unknown[]) => ({ items, page: 1, pageSize: 50, totalCount: items.length });
const msg = (over: Record<string, unknown>) => ({
  id: 'm1',
  role: 'user',
  content: 'Doanh thu?',
  artifacts: null,
  status: 'Completed',
  errorCode: null,
  feedback: null,
  createdAt: '2025-03-01T00:00:00Z',
  completedAt: '2025-03-01T00:00:00Z',
  ...over,
});
const sse = (...events: [string, unknown][]) =>
  events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');

/** Luồng SSE đẩy `head`, rồi (nếu `tail` có) đẩy tiếp sau khi `release()` được gọi; không có tail thì treo. */
function sseStream(head: string, tail?: string) {
  let release = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(enc.encode(head));
      release = () => {
        if (tail !== undefined) {
          c.enqueue(enc.encode(tail));
          c.close();
        }
      };
    },
  });
  return { body, release: () => release() };
}

function mockBase(messages: unknown[] = [], sessions: unknown[] = [session]) {
  server.use(
    http.get(`${API}/datasets`, () => HttpResponse.json(paged([dataset]))),
    http.get(`${API}/analysis/sessions`, () => HttpResponse.json(paged(sessions))),
    http.get(`${API}/analysis/sessions/s1/messages`, () => HttpResponse.json(messages)),
  );
}

const sseHeaders = { headers: { 'Content-Type': 'text/event-stream' } };

describe('AnalysisPage', () => {
  it('lists sessions and creates one for a ready dataset', async () => {
    let body: unknown;
    mockBase([], []);
    server.use(
      http.post(`${API}/analysis/sessions`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(session, { status: 201 });
      }),
    );
    const { router } = renderApp(<AnalysisPage />, { route: '/analysis', path: PATH });

    expect(await screen.findByText('Chưa có phiên phân tích')).toBeInTheDocument();
    await userEvent.selectOptions(await screen.findByLabelText('Dữ liệu'), 'd1');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo phiên' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/analysis/s1'));
    expect(body).toEqual({ datasetIds: ['d1'] });
  });

  it('streams an answer then shows the saved message', async () => {
    let saved: unknown[] = [];
    mockBase();
    server.use(http.get(`${API}/analysis/sessions/s1/messages`, () => HttpResponse.json(saved)));
    const chart = { type: 'bar', title: 'T', x: 'k', y: 'v', data: [{ k: 'A', v: 1 }] };
    const stream = sseStream(
      sse(['step', { tool: 'run_sql', sql: 'SELECT 1' }], ['token', { text: 'Đang tính ' }]),
      sse(['done', { answer: '**Tổng** 3 đơn', charts: [chart], sql: ['SELECT 1'], message_id: 'm2' }]),
    );
    server.use(
      http.post(`${API}/analysis/sessions/s1/messages`, () => new HttpResponse(stream.body, sseHeaders)),
    );
    renderApp(<AnalysisPage />, { route: '/analysis/s1', path: PATH });

    await userEvent.type(await screen.findByLabelText('Câu hỏi'), 'Doanh thu?');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }));

    expect(await screen.findByText('Đang truy vấn dữ liệu…')).toBeInTheDocument();
    expect(await screen.findByText('Đang tính')).toBeInTheDocument();

    saved = [
      msg({}),
      msg({
        id: 'm2',
        role: 'assistant',
        content: '**Tổng** 3 đơn',
        artifacts: { charts: [chart], sql: ['SELECT 1'] },
      }),
    ];
    stream.release();

    expect(await screen.findByText('Tổng', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('Đang truy vấn dữ liệu…')).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Xem SQL'));
    expect(screen.getByText('SELECT 1')).toBeVisible();
    expect(screen.getByText('T')).toBeInTheDocument();
  });

  it('cancel aborts the stream', async () => {
    mockBase();
    server.use(
      http.post(
        `${API}/analysis/sessions/s1/messages`,
        () => new HttpResponse(sseStream(sse(['step', { tool: 'run_sql', sql: 'x' }])).body, sseHeaders),
      ),
    );
    renderApp(<AnalysisPage />, { route: '/analysis/s1', path: PATH });

    await userEvent.type(await screen.findByLabelText('Câu hỏi'), 'Doanh thu?');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    await screen.findByText('Đang truy vấn dữ liệu…');
    await userEvent.click(screen.getByRole('button', { name: 'Huỷ' }));

    await waitFor(() => expect(screen.queryByText('Đang truy vấn dữ liệu…')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Huỷ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('failed answer offers retry', async () => {
    let sent: unknown;
    mockBase([
      msg({ content: 'Doanh thu Miền Trung?' }),
      msg({ id: 'm2', role: 'assistant', content: '', status: 'Failed', errorCode: 'LLM_ERROR' }),
    ]);
    server.use(
      http.post(`${API}/analysis/sessions/s1/messages`, async ({ request }) => {
        sent = await request.json();
        return new HttpResponse(
          sse(['done', { answer: 'ok', charts: [], sql: [], message_id: 'm3' }]),
          sseHeaders,
        );
      }),
    );
    renderApp(<AnalysisPage />, { route: '/analysis/s1', path: PATH });

    expect(await screen.findByText('Không trả lời được.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    await waitFor(() => expect(sent).toEqual({ content: 'Doanh thu Miền Trung?' }));
  });

  it('409 shows the server message', async () => {
    mockBase();
    server.use(
      http.post(`${API}/analysis/sessions/s1/messages`, () =>
        HttpResponse.json(
          { status: 409, title: 'Phiên đang trả lời câu hỏi trước, vui lòng chờ.' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    renderApp(<AnalysisPage />, { route: '/analysis/s1', path: PATH });

    await userEvent.type(await screen.findByLabelText('Câu hỏi'), 'Doanh thu?');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Phiên đang trả lời câu hỏi trước, vui lòng chờ.',
    );
  });

  it('feedback toggles', async () => {
    let feedback: unknown;
    mockBase([msg({}), msg({ id: 'm2', role: 'assistant', content: 'Đáp án' })]);
    server.use(
      http.post(`${API}/analysis/messages/m2/feedback`, async ({ request }) => {
        feedback = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<AnalysisPage />, { route: '/analysis/s1', path: PATH });

    const answer = (await screen.findByText('Đáp án')).closest('article')!;
    await userEvent.click(within(answer as HTMLElement).getByRole('button', { name: 'Hữu ích' }));

    await waitFor(() => expect(feedback).toEqual({ value: 1 }));
  });

  it('deletes a session after confirmation and navigates back to /analysis', async () => {
    let deletedId = '';
    mockBase();
    server.use(
      http.delete(`${API}/analysis/sessions/:id`, ({ params }) => {
        deletedId = String(params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = renderApp(<AnalysisPage />, { route: '/analysis/s1', path: PATH });

    await userEvent.click(await screen.findByRole('button', { name: 'Xóa phiên Phân tích Bán lẻ 2025' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xóa phiên' }));

    await waitFor(() => expect(deletedId).toBe('s1'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/analysis'));
  });

  it('sends a prompt starter when clicked in an empty session', async () => {
    let sent: unknown;
    mockBase([]);
    server.use(
      http.post(`${API}/analysis/sessions/s1/messages`, async ({ request }) => {
        sent = await request.json();
        return new HttpResponse(
          sse(['done', { answer: 'Kết quả', charts: [], sql: [], message_id: 'm2' }]),
          sseHeaders,
        );
      }),
    );
    renderApp(<AnalysisPage />, { route: '/analysis/s1', path: PATH });

    const starter = await screen.findByRole('button', {
      name: 'Tổng doanh thu và lợi nhuận gộp theo từng tháng?',
    });
    await userEvent.click(starter);

    await waitFor(() =>
      expect(sent).toEqual({ content: 'Tổng doanh thu và lợi nhuận gộp theo từng tháng?' }),
    );
  });
});

describe('AnalysisPage safety and live state', () => {
  it('markdown images are not loaded and links open safely', async () => {
    mockBase([
      msg({}),
      msg({
        id: 'm2',
        role: 'assistant',
        content: 'Xem ![x](https://evil.test/leak.png?d=1) và [nguồn](https://example.test)',
      }),
    ]);
    renderApp(<AnalysisPage />, { route: '/analysis/s1', path: PATH });

    const link = await screen.findByRole('link', { name: 'nguồn' });
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(document.querySelector('img')).toBeNull();
  });

  it('saved Streaming placeholder is hidden while the live answer is shown', async () => {
    let saved: unknown[] = [];
    mockBase();
    server.use(http.get(`${API}/analysis/sessions/s1/messages`, () => HttpResponse.json(saved)));
    server.use(
      http.post(`${API}/analysis/sessions/s1/messages`, () => {
        saved = [msg({}), msg({ id: 'm2', role: 'assistant', content: '', status: 'Streaming' })];
        return new HttpResponse(sseStream(sse(['step', { tool: 'run_sql', sql: 'x' }])).body, sseHeaders);
      }),
    );
    renderApp(<AnalysisPage />, { route: '/analysis/s1', path: PATH });

    await userEvent.type(await screen.findByLabelText('Câu hỏi'), 'Doanh thu?');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    await screen.findByText('Đang truy vấn dữ liệu…');
    await screen.findByText('Doanh thu?', { selector: 'p' });

    expect(screen.queryByText('Đang trả lời…')).not.toBeInTheDocument();
  });
});
