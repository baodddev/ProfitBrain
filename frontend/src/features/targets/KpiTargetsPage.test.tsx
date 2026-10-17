import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { KpiTargetsPage } from './KpiTargetsPage';

const dataset = {
  id: 'd1',
  name: 'Bán lẻ 2025',
  currentVersionId: 'v1',
  minDate: '2025-01-01',
  maxDate: '2025-12-31',
};

describe('KpiTargetsPage', () => {
  it('reads back a typed amount in short form', async () => {
    server.use(
      http.get(`${API}/datasets`, () =>
        HttpResponse.json({ items: [dataset], page: 1, pageSize: 100, totalCount: 1 }),
      ),
      http.get(`${API}/kpi-targets`, () => HttpResponse.json([])),
    );
    renderApp(<KpiTargetsPage />);

    await userEvent.type(await screen.findByLabelText('Doanh thu'), '24000000000');
    expect(screen.getByText('= 24 tỷ')).toBeInTheDocument();
  });

  it('loads and saves changed targets', async () => {
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const puts: unknown[] = [];
    const deletes: string[] = [];
    server.use(
      http.get(`${API}/datasets`, () =>
        HttpResponse.json({ items: [dataset], page: 1, pageSize: 100, totalCount: 1 }),
      ),
      http.get(`${API}/kpi-targets`, ({ request }) => {
        const p = new URL(request.url).searchParams;
        expect(p.get('datasetId')).toBe('d1');
        expect(p.get('month')).toBe(month);
        return HttpResponse.json([
          { id: 't1', datasetId: 'd1', kpiCode: 'revenue', month, target: 1000 },
          { id: 't2', datasetId: 'd1', kpiCode: 'gross_profit', month, target: 500 },
        ]);
      }),
      http.put(`${API}/kpi-targets`, async ({ request }) => {
        puts.push(await request.json());
        return HttpResponse.json({});
      }),
      http.delete(`${API}/kpi-targets/:id`, ({ params }) => {
        deletes.push(String(params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(<KpiTargetsPage />);

    const revenue = await screen.findByLabelText('Doanh thu');
    await waitFor(() => expect(revenue).toHaveValue(1000));
    await userEvent.clear(revenue);
    await userEvent.type(revenue, '2000');
    await userEvent.type(screen.getByLabelText('Số đơn'), '50');
    await userEvent.clear(screen.getByLabelText('Lợi nhuận gộp'));
    await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts).toEqual(
      expect.arrayContaining([
        { datasetId: 'd1', month, kpiCode: 'revenue', target: 2000 },
        { datasetId: 'd1', month, kpiCode: 'orders', target: 50 },
      ]),
    );
    expect(deletes).toEqual(['t2']);
    expect(await screen.findByText('Đã lưu mục tiêu')).toBeInTheDocument();
  });
});
