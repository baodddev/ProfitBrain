import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { build } from 'vite';
import { contentSecurityPolicy } from '../csp.ts';
import { collectCspViolations } from './login.ts';

const APP_ORIGIN = 'http://localhost:5173';
const AUTHORITY = 'https://localhost:5001';
const API = 'https://localhost:5002/api/v1';
const DIST_DIR = join(process.cwd(), 'test-results', 'visual-build');
const OUT_DIR = process.env.VISUAL_QA_OUTPUT ?? 'test-results/visual';
const CSP_HEADER = contentSecurityPolicy([AUTHORITY, 'https://localhost:5002']);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
] as const;

const THEMES = ['light', 'dark'] as const;

/** Axe phải đo màu cuối cùng sau khi browser chuyển theme và tải font. */
async function waitForVisualSettling(page: Page) {
  await page.evaluate(async () => {
    const browser = globalThis as unknown as {
      requestAnimationFrame: (callback: () => void) => void;
      document: {
        fonts: { ready: Promise<unknown> };
        getAnimations: () => {
          constructor: { name: string };
          finished: Promise<unknown>;
        }[];
      };
    };
    const settling = async () => {
      await browser.document.fonts.ready;
      await new Promise<void>((resolve) => {
        browser.requestAnimationFrame(() => browser.requestAnimationFrame(resolve));
      });
      const transitions = browser.document
        .getAnimations()
        .filter((a) => a.constructor.name === 'CSSTransition');
      await Promise.allSettled(transitions.map((a) => a.finished));
    };
    // Sau khi đổi kích thước viewport, Chromium có thể giữ transition của một phần tử vừa ẩn ở trạng thái pending.
    await Promise.race([settling(), new Promise<void>((resolve) => setTimeout(resolve, 350))]);
  });
}

async function installMockStack(page: Page, emptyDatasets = false, densePreview = false) {
  // Phục vụ trực tiếp bản build dist/ kèm đúng header CSP của nginx/vite preview qua CDP
  await page.route(`${APP_ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const cleanPath = decodeURIComponent(url.pathname);
    const candidate = join(DIST_DIR, cleanPath);
    const isFile = existsSync(candidate) && statSync(candidate).isFile();

    if (isFile) {
      const ext = extname(candidate).toLowerCase();
      return route.fulfill({
        status: 200,
        headers: {
          'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
          'Content-Security-Policy': CSP_HEADER,
          'X-Content-Type-Options': 'nosniff',
        },
        body: readFileSync(candidate),
      });
    }

    if (cleanPath.startsWith('/assets/')) {
      return route.fulfill({ status: 404, body: 'Not Found' });
    }

    return route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': CSP_HEADER,
        'X-Content-Type-Options': 'nosniff',
      },
      body: readFileSync(join(DIST_DIR, 'index.html')),
    });
  });

  const corsHeaders = {
    'Access-Control-Allow-Origin': APP_ORIGIN,
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  };

  await page.route(`${AUTHORITY}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: corsHeaders });
    }
    if (url.pathname.endsWith('/openid-configuration')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({
          issuer: `${AUTHORITY}/`,
          authorization_endpoint: `${AUTHORITY}/connect/authorize`,
          token_endpoint: `${AUTHORITY}/connect/token`,
          end_session_endpoint: `${AUTHORITY}/connect/endsession`,
          revocation_endpoint: `${AUTHORITY}/connect/revoke`,
        }),
      });
    }
    if (url.pathname.endsWith('/connect/authorize')) {
      const state = url.searchParams.get('state') ?? '';
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        // Tạo navigation riêng để Playwright phục vụ callback từ dist/ dù Vite dev đang chạy.
        body: `<meta http-equiv="refresh" content="0;url=${APP_ORIGIN}/callback?code=qa-code&amp;state=${encodeURIComponent(state)}">`,
      });
    }
    if (url.pathname.endsWith('/connect/token')) {
      const now = Math.floor(Date.now() / 1000);
      const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url');
      const idToken = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
        iss: `${AUTHORITY}/`,
        sub: 'u-admin',
        aud: 'profitbrain-spa',
        iat: now,
        exp: now + 3600,
      })}.sig`;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({
          access_token: 'qa-access-token',
          token_type: 'Bearer',
          expires_in: 900,
          id_token: idToken,
          scope: 'openid profile email offline_access api analysis',
        }),
      });
    }
    return route.fulfill({ status: 200, headers: corsHeaders, body: '{}' });
  });

  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1', '');
    if (req.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: corsHeaders });
    }
    const json = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify(data),
      });

    if (path === '/me') {
      return json({
        id: 'u-admin',
        email: 'admin@profitbrain.local',
        fullName: 'Nguyễn Minh Quân',
        tenant: { id: 't1', name: 'Công ty Cổ phần Bán lẻ Việt', plan: 'Enterprise' },
        roles: ['Admin'],
        permissions: [
          'tenant.manage',
          'user.manage',
          'dataset.read',
          'dataset.write',
          'kpi.read',
          'kpi.manage',
          'analysis.use',
          'report.read',
          'report.export',
          'dashboard.manage',
          'audit.read',
        ],
      });
    }
    if (path === '/me/sessions') {
      return json([
        { id: 'sess-1', client: 'profitbrain-spa', createdAt: '2026-10-17T08:30:00Z' },
        { id: 'sess-2', client: 'profitbrain-spa', createdAt: '2026-10-16T14:15:00Z' },
      ]);
    }
    if (path === '/notifications') {
      return json({
        unreadCount: 2,
        items: [
          {
            id: 'n1',
            type: 'report.completed',
            title: 'Báo cáo Quý 3 đã hoàn tất',
            body: 'Báo cáo tổng hợp doanh thu Bán lẻ 2026 đã sẵn sàng tải PDF/Excel.',
            link: '/reports/r1',
            createdAt: '2026-10-17T08:00:00Z',
            readAt: null,
          },
          {
            id: 'n2',
            type: 'kpi.alert',
            title: 'KPI Doanh thu tháng 10 đạt 82%',
            body: 'Tiến độ doanh thu đang bám sát mục tiêu tháng.',
            link: '/kpi-targets',
            createdAt: '2026-10-17T07:00:00Z',
            readAt: null,
          },
        ],
      });
    }
    if (path === '/datasets') {
      if (emptyDatasets) return json({ page: 1, pageSize: 20, totalCount: 0, items: [] });
      return json({
        page: 1,
        pageSize: 20,
        totalCount: 2,
        items: [
          {
            id: 'd1',
            name: 'Doanh thu Bán lẻ Toàn quốc 2026',
            description: 'Dữ liệu bán hàng đa kênh từ hệ thống POS và TMĐT',
            currentVersionId: 'v1',
            rowCount: 148520,
            minDate: '2026-01-01',
            maxDate: '2026-09-30',
            lastImportedAt: '2026-10-01T03:15:00Z',
            createdAt: '2026-01-05T02:00:00Z',
          },
          {
            id: 'd2',
            name: 'Dữ liệu Chi nhánh Miền Trung Q4',
            description: 'Đang chờ tải file đối soát tháng 10',
            currentVersionId: null,
            rowCount: null,
            minDate: null,
            maxDate: null,
            lastImportedAt: null,
            createdAt: '2026-10-15T04:00:00Z',
          },
        ],
      });
    }
    if (path === '/datasets/d1') {
      return json({
        id: 'd1',
        name: 'Doanh thu Bán lẻ Toàn quốc 2026',
        description: 'Dữ liệu bán hàng đa kênh từ hệ thống POS và TMĐT',
        sourceType: 'Upload',
        currentVersionId: 'v1',
        createdAt: '2026-01-05T02:00:00Z',
        updatedAt: '2026-10-01T03:15:00Z',
        schema: {
          culture: 'vi-VN',
          dateFormat: 'dd/MM/yyyy',
          columns: {
            txn_date: 'Ngày HĐ',
            revenue: 'Thành tiền',
            cost: 'Giá vốn',
            quantity: 'Số lượng',
            category: 'Nhóm hàng',
            region: 'Vùng miền',
            channel: 'Kênh bán',
          },
          extraColumns: ['Mã cửa hàng', 'Nhân viên'],
        },
      });
    }
    if (path === '/datasets/d1/versions') {
      return json({
        page: 1,
        pageSize: 10,
        totalCount: 2,
        items: [
          {
            id: 'v1',
            status: 'Ready',
            originalFileName: 'ban-le-toan-quoc-q1-q3-2026.xlsx',
            fileSize: 14582912,
            format: 'Xlsx',
            rowCount: 148520,
            isCurrent: true,
            createdAt: '2026-10-01T03:12:00Z',
            completedAt: '2026-10-01T03:15:00Z',
          },
          {
            id: 'v0',
            status: 'Failed',
            originalFileName: 'ban-le-ban-nhap-loi.csv',
            fileSize: 2048576,
            format: 'Csv',
            rowCount: null,
            isCurrent: false,
            createdAt: '2026-09-28T02:00:00Z',
            completedAt: '2026-09-28T02:01:00Z',
          },
        ],
      });
    }
    if (path === '/datasets/fields') {
      return json([
        { key: 'txn_date', label: 'Ngày giao dịch', required: true },
        { key: 'revenue', label: 'Doanh thu', required: true },
        { key: 'cost', label: 'Giá vốn', required: false },
        { key: 'quantity', label: 'Số lượng', required: false },
        { key: 'category', label: 'Danh mục sản phẩm', required: false },
        { key: 'region', label: 'Khu vực', required: false },
        { key: 'channel', label: 'Kênh bán hàng', required: false },
      ]);
    }
    if (path === '/datasets/d1/versions/v-map') {
      return json({
        id: 'v-map',
        status: 'AwaitingMapping',
        originalFileName: 'ban-le-thang-10-2026.csv',
        fileSize: 4821500,
        format: 'Csv',
        rowCount: null,
        isCurrent: false,
        createdAt: '2026-10-17T08:00:00Z',
        completedAt: null,
        detectedColumns: {
          headers: [
            'Ngày HĐ',
            'Thành tiền',
            'Giá vốn',
            'Số lượng',
            'Nhóm hàng',
            'Vùng miền',
            'Kênh bán',
            'Mã cửa hàng',
          ],
          sampleRows: [
            [
              '15/10/2026',
              '48.500.000',
              '36.200.000',
              '2',
              'Thiết bị số',
              'Miền Nam',
              'Cửa hàng flagship',
              'HCM-01',
            ],
            [
              '16/10/2026',
              '19.200.000',
              '13.500.000',
              '3',
              'Phụ kiện & Màn hình',
              'Miền Bắc',
              'Thương mại điện tử',
              'HN-03',
            ],
          ],
          suggestedMapping: {
            culture: 'vi-VN',
            dateFormat: 'dd/MM/yyyy',
            columns: {
              txn_date: 'Ngày HĐ',
              revenue: 'Thành tiền',
              cost: 'Giá vốn',
              quantity: 'Số lượng',
              category: 'Nhóm hàng',
              region: 'Vùng miền',
              channel: 'Kênh bán',
            },
            extraColumns: ['Mã cửa hàng'],
          },
        },
      });
    }
    if (path === '/datasets/d1/versions/v0') {
      return json({
        id: 'v0',
        status: 'Failed',
        originalFileName: 'ban-le-ban-nhap-loi.csv',
        fileSize: 2048576,
        format: 'Csv',
        rowCount: null,
        isCurrent: false,
        createdAt: '2026-09-28T02:00:00Z',
        completedAt: '2026-09-28T02:01:00Z',
        errorReport: {
          totalErrors: 3,
          message: null,
          errors: [
            {
              row: 14,
              column: 'Ngày HĐ',
              value: '32/09/2026',
              message: 'Ngày tháng không hợp lệ theo định dạng dd/MM/yyyy',
            },
            {
              row: 48,
              column: 'Thành tiền',
              value: 'N/A',
              message: 'Giá trị doanh thu không phải là số hợp lệ',
            },
            { row: 109, column: 'Số lượng', value: '-5', message: 'Số lượng bán không được nhỏ hơn 0' },
          ],
        },
      });
    }
    if (path === '/datasets/d1/preview') {
      const sample = [
        {
          txnDate: '2026-09-28',
          revenue: 48500000,
          productCode: 'SP-101',
          productName: 'Laptop Doanh nhân Pro 14',
          category: 'Thiết bị số',
          region: 'Miền Nam',
          channel: 'Cửa hàng flagship',
          customerSegment: 'Doanh nghiệp B2B',
          quantity: 2,
          cost: 36200000,
          discount: 1500000,
          extra: { 'Mã cửa hàng': 'HCM-01' },
        },
        {
          txnDate: '2026-09-29',
          revenue: 19200000,
          productCode: 'SP-204',
          productName: 'Màn hình Đồ họa 27 inch 4K',
          category: 'Phụ kiện & Màn hình',
          region: 'Miền Bắc',
          channel: 'Thương mại điện tử',
          customerSegment: 'Cá nhân VIP',
          quantity: 3,
          cost: 13500000,
          discount: 600000,
          extra: { 'Mã cửa hàng': 'HN-03' },
        },
      ];
      const rows = densePreview
        ? Array.from({ length: 100 }, (_, index) => ({
            ...sample[index % sample.length],
            productName: `Dòng kiểm thử ${index + 1} · Sản phẩm có tên tiếng Việt dài`,
            extra: { ...sample[index % sample.length].extra, 'Mã tham chiếu': 'PB'.repeat(60) },
          }))
        : sample;
      return json({ versionId: 'v1', rows });
    }
    if (path === '/kpis/summary') {
      return json({
        from: '2026-01-01',
        to: '2026-09-30',
        previousFrom: '2025-04-06',
        previousTo: '2025-12-31',
        kpis: [
          { code: 'revenue', value: 259070000000, previous: 218400000000 },
          { code: 'gross_profit', value: 84200000000, previous: 69800000000 },
          { code: 'gross_margin_pct', value: 32.5, previous: 31.96 },
          { code: 'orders', value: 148520, previous: 131200 },
          { code: 'units', value: 412800, previous: 379000 },
          { code: 'discount', value: 6450000000, previous: 7100000000 },
          { code: 'avg_order_value', value: 1744344, previous: 1664634 },
        ],
      });
    }
    if (path === '/metrics/timeseries') {
      return json([
        { key: '2026-04', revenue: 26500000000, grossProfit: 8400000000, orders: 15200 },
        { key: '2026-05', revenue: 28100000000, grossProfit: 9100000000, orders: 16100 },
        { key: '2026-06', revenue: 29400000000, grossProfit: 9650000000, orders: 16900 },
        { key: '2026-07', revenue: 31200000000, grossProfit: 10300000000, orders: 17800 },
        { key: '2026-08', revenue: 33800000000, grossProfit: 11200000000, orders: 19400 },
        { key: '2026-09', revenue: 36900000000, grossProfit: 12450000000, orders: 21100 },
      ]);
    }
    if (path === '/metrics/breakdown') {
      const dim = url.searchParams.get('dimension');
      if (dim === 'region') {
        return json([
          { key: 'Miền Nam', revenue: 128000000000, grossProfit: 42500000000, orders: 72000 },
          { key: 'Miền Bắc', revenue: 89000000000, grossProfit: 28900000000, orders: 51000 },
          { key: 'Miền Trung', revenue: 42070000000, grossProfit: 12800000000, orders: 25520 },
        ]);
      }
      if (dim === 'channel') {
        return json([
          { key: 'Cửa hàng bán lẻ', revenue: 115000000000, grossProfit: 38000000000, orders: 64000 },
          { key: 'Thương mại điện tử', revenue: 86000000000, grossProfit: 27500000000, orders: 54000 },
          { key: 'Đại lý B2B', revenue: 58070000000, grossProfit: 18700000000, orders: 30520 },
        ]);
      }
      return json([
        { key: 'Thiết bị số', revenue: 112000000000, grossProfit: 36800000000, orders: 48000 },
        { key: 'Điện gia dụng', revenue: 84000000000, grossProfit: 27400000000, orders: 52000 },
        { key: 'Phụ kiện', revenue: 63070000000, grossProfit: 20000000000, orders: 48520 },
      ]);
    }
    if (path === '/metrics/top') {
      return json([
        { key: 'Laptop Doanh nhân Pro 14', revenue: 32500000000, grossProfit: 9800000000, orders: 1420 },
        { key: 'Điện thoại Flagship X5', revenue: 28400000000, grossProfit: 8500000000, orders: 2150 },
        { key: 'Màn hình Đồ họa 27 inch 4K', revenue: 19800000000, grossProfit: 6900000000, orders: 3100 },
      ]);
    }
    if (path === '/analysis/sessions') {
      return json({
        page: 1,
        pageSize: 50,
        totalCount: 1,
        items: [
          {
            id: 's1',
            title: 'Phân tích Biên lợi nhuận Quý 3/2026',
            datasetIds: ['d1'],
            createdAt: '2026-10-17T07:00:00Z',
            lastActivityAt: '2026-10-17T08:25:00Z',
          },
        ],
      });
    }
    if (path === '/analysis/sessions/s1/messages') {
      return json([
        {
          id: 'm1',
          role: 'user',
          content: 'So sánh doanh thu và biên lợi nhuận gộp giữa các khu vực trong Quý 3?',
          artifacts: null,
          status: 'Completed',
          errorCode: null,
          feedback: null,
          createdAt: '2026-10-17T08:24:00Z',
          completedAt: '2026-10-17T08:24:00Z',
        },
        {
          id: 'm2',
          role: 'assistant',
          content:
            '## Kết quả phân tích Quý 3/2026\n\n**Miền Nam** dẫn đầu với doanh thu **128 tỷ ₫** (chiếm 49,4% toàn hệ thống) và biên lợi nhuận gộp đạt **33,2%**.\n\n| Khu vực | Doanh thu | Lợi nhuận gộp | Biên LN |\n| --- | --- | --- | --- |\n| Miền Nam | 128.000.000.000 ₫ | 42.500.000.000 ₫ | 33,2% |\n| Miền Bắc | 89.000.000.000 ₫ | 28.900.000.000 ₫ | 32,5% |\n| Miền Trung | 42.070.000.000 ₫ | 12.800.000.000 ₫ | 30,4% |',
          artifacts: {
            charts: [
              {
                type: 'bar',
                title: 'Doanh thu theo khu vực',
                x: 'region',
                y: 'revenue',
                data: [
                  { region: 'Miền Nam', revenue: 128000000000 },
                  { region: 'Miền Bắc', revenue: 89000000000 },
                  { region: 'Miền Trung', revenue: 42070000000 },
                ],
              },
            ],
            sql: [
              'SELECT region, SUM(revenue) AS revenue, SUM(revenue - COALESCE(cost, 0)) AS gross_profit\nFROM current_sales\nGROUP BY region\nORDER BY revenue DESC;',
            ],
          },
          status: 'Completed',
          errorCode: null,
          feedback: 1,
          createdAt: '2026-10-17T08:24:02Z',
          completedAt: '2026-10-17T08:24:12Z',
        },
      ]);
    }
    if (path === '/reports') {
      return json({
        page: 1,
        pageSize: 50,
        totalCount: 1,
        items: [
          {
            id: 'r1',
            type: 'ai_summary',
            datasetId: 'd1',
            datasetName: 'Doanh thu Bán lẻ Toàn quốc 2026',
            from: '2026-01-01',
            to: '2026-09-30',
            region: null,
            status: 'Completed',
            error: null,
            createdAt: '2026-10-17T08:00:00Z',
            completedAt: '2026-10-17T08:00:25Z',
            result: null,
          },
        ],
      });
    }
    if (path === '/reports/r1') {
      return json({
        id: 'r1',
        type: 'ai_summary',
        datasetId: 'd1',
        datasetName: 'Doanh thu Bán lẻ Toàn quốc 2026',
        from: '2026-01-01',
        to: '2026-09-30',
        region: null,
        status: 'Completed',
        error: null,
        createdAt: '2026-10-17T08:00:00Z',
        completedAt: '2026-10-17T08:00:25Z',
        result: {
          period: { from: '2026-01-01', to: '2026-09-30', region: null },
          kpis: {
            revenue: 259070000000,
            gross_profit: 84200000000,
            gross_margin_pct: 32.5,
            orders: 148520,
            units: 412800,
            discount: 6450000000,
            avg_order_value: 1744344,
          },
          sections: [
            {
              title: 'Cơ cấu theo danh mục',
              table: [
                { category: 'Thiết bị số', revenue: 112000000000 },
                { category: 'Điện gia dụng', revenue: 84000000000 },
                { category: 'Phụ kiện', revenue: 63070000000 },
              ],
              chart: { type: 'bar', title: 'Cơ cấu theo danh mục', x: 'category', y: 'revenue', data: [] },
            },
          ],
          summary:
            '## Nhận xét tổng quan\n- Doanh thu 9 tháng đầu năm 2026 tăng trưởng **18,6%** so với cùng kỳ.\n- Nhóm **Thiết bị số** đóng góp tỷ trọng lớn nhất và duy trì biên lợi nhuận ổn định.',
        },
      });
    }
    if (path === '/kpi-targets') {
      return json([
        { id: 't1', datasetId: 'd1', kpiCode: 'revenue', month: '2026-11-01', target: 35000000000 },
        { id: 't2', datasetId: 'd1', kpiCode: 'gross_profit', month: '2026-11-01', target: 11500000000 },
        { id: 't3', datasetId: 'd1', kpiCode: 'orders', month: '2026-11-01', target: 20000 },
      ]);
    }
    if (path === '/users') {
      return json({
        page: 1,
        pageSize: 20,
        totalCount: 3,
        items: [
          {
            id: 'u-admin',
            email: 'admin@profitbrain.local',
            fullName: 'Nguyễn Minh Quân',
            status: 'Active',
            roles: ['Admin'],
            createdAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 'u-2',
            email: 'lan.tran@profitbrain.local',
            fullName: 'Trần Hương Lan',
            status: 'Active',
            roles: ['Analyst'],
            createdAt: '2026-03-10T02:00:00Z',
          },
          {
            id: 'u-3',
            email: 'minh.le@profitbrain.local',
            fullName: '',
            status: 'Invited',
            roles: ['Viewer'],
            createdAt: '2026-10-16T09:00:00Z',
          },
        ],
      });
    }
    if (path === '/roles') {
      return json([
        {
          id: 'r-admin',
          name: 'Admin',
          description: 'Toàn quyền quản trị tổ chức, thành viên và dữ liệu',
          isSystem: true,
          permissions: [
            'user.manage',
            'dataset.read',
            'dataset.write',
            'kpi.read',
            'kpi.manage',
            'audit.read',
          ],
        },
        {
          id: 'r-analyst',
          name: 'Analyst',
          description: 'Phân tích dữ liệu, đặt mục tiêu KPI và tạo báo cáo AI',
          isSystem: true,
          permissions: [
            'dataset.read',
            'dataset.write',
            'kpi.read',
            'kpi.manage',
            'analysis.use',
            'report.read',
          ],
        },
        {
          id: 'r-custom',
          name: 'Trưởng vùng Kinh doanh',
          description: 'Theo dõi KPI tổng quan và đọc báo cáo định kỳ',
          isSystem: false,
          permissions: ['dataset.read', 'kpi.read', 'report.read'],
        },
      ]);
    }
    if (path === '/roles/r-custom') {
      return json({
        id: 'r-custom',
        name: 'Trưởng vùng Kinh doanh',
        description: 'Theo dõi KPI tổng quan và đọc báo cáo định kỳ',
        isSystem: false,
        permissions: ['dataset.read', 'kpi.read', 'report.read'],
      });
    }
    if (path === '/permissions') {
      return json([
        { code: 'dataset.read', description: 'Xem dữ liệu' },
        { code: 'dataset.write', description: 'Tải lên, sửa và xóa dữ liệu' },
        { code: 'kpi.read', description: 'Xem chỉ số KPI và biểu đồ tổng quan' },
        { code: 'kpi.manage', description: 'Thiết lập mục tiêu KPI tháng' },
        { code: 'analysis.use', description: 'Hỏi đáp với trợ lý phân tích AI' },
        { code: 'report.read', description: 'Xem báo cáo kinh doanh' },
        { code: 'report.export', description: 'Tạo và tải báo cáo PDF/Excel' },
        { code: 'user.manage', description: 'Quản lý thành viên và vai trò' },
        { code: 'audit.read', description: 'Xem nhật ký truy vấn AI' },
      ]);
    }
    if (path === '/audit-logs') {
      return json({
        page: 1,
        pageSize: 20,
        totalCount: 2,
        items: [
          {
            id: 'a1',
            userId: 'u-admin',
            userEmail: 'admin@profitbrain.local',
            action: 'analysis.query',
            entityType: 'analysis_message',
            entityId: 'm2',
            metadata: {
              question: 'So sánh doanh thu và biên lợi nhuận gộp giữa các khu vực trong Quý 3?',
              sql: ['SELECT region, SUM(revenue) AS revenue FROM current_sales GROUP BY region;'],
            },
            createdAt: '2026-10-17T08:24:12Z',
          },
          {
            id: 'a2',
            userId: 'u-2',
            userEmail: 'lan.tran@profitbrain.local',
            action: 'analysis.query',
            entityType: 'analysis_message',
            entityId: 'm9',
            metadata: {
              question: 'Top 10 sản phẩm có biên lợi nhuận cao nhất tháng 9?',
              sql: [
                'SELECT product_name, SUM(revenue - cost) AS profit FROM current_sales GROUP BY product_name LIMIT 10;',
              ],
            },
            createdAt: '2026-10-17T06:10:00Z',
          },
        ],
      });
    }
    return json({});
  });
}

const QA_ROUTES = [
  { slug: 'dashboard', path: '/dashboard', heading: 'Tổng quan' },
  { slug: 'datasets', path: '/datasets', heading: 'Dữ liệu' },
  { slug: 'dataset-detail', path: '/datasets/d1', heading: 'Doanh thu Bán lẻ Toàn quốc 2026' },
  { slug: 'import-mapping', path: '/datasets/d1/versions/v-map', heading: 'ban-le-thang-10-2026.csv' },
  { slug: 'import-errors', path: '/datasets/d1/versions/v0', heading: 'ban-le-ban-nhap-loi.csv' },
  { slug: 'analysis', path: '/analysis/s1', heading: 'Phân tích AI' },
  { slug: 'reports', path: '/reports/r1', heading: 'Báo cáo' },
  { slug: 'kpi-targets', path: '/kpi-targets', heading: 'Mục tiêu KPI' },
  { slug: 'users', path: '/admin/users', heading: 'Thành viên' },
  { slug: 'roles', path: '/admin/roles', heading: 'Vai trò' },
  { slug: 'role-form', path: '/admin/roles/r-custom', heading: 'Trưởng vùng Kinh doanh' },
  { slug: 'audit', path: '/admin/audit', heading: 'Nhật ký' },
  { slug: 'profile', path: '/me/profile', heading: 'Hồ sơ' },
  { slug: 'sessions', path: '/me/sessions', heading: 'Phiên đăng nhập' },
] as const;

test.describe('Visual QA & Cross-Viewport Accessibility', () => {
  test.skip(!process.env.VISUAL_QA, 'Chỉ chạy khi bật VISUAL_QA=1');
  test.use({ reducedMotion: 'reduce' });

  test.beforeAll(async () => {
    await build({ mode: 'development', logLevel: 'error', build: { outDir: DIST_DIR } });
  });

  test('duyệt các trang chính ở 3 viewport × 2 theme, không tràn ngang, 0 lỗi axe serious/critical, 0 lỗi CSP', async ({
    page,
  }) => {
    mkdirSync(OUT_DIR, { recursive: true });
    const csp = collectCspViolations(page);
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await installMockStack(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${APP_ORIGIN}/dashboard`);
    await expect(page.getByRole('heading', { name: 'Tổng quan', level: 1 })).toBeVisible({ timeout: 30_000 });

    // Điều hướng nội bộ trong SPA (giữ nguyên access token trong bộ nhớ, đúng kiến trúc F3)
    const navigateSpa = async (to: string) => {
      await page.evaluate((path) => {
        const g = globalThis as unknown as {
          history: { pushState: (d: unknown, t: string, u: string) => void };
          dispatchEvent: (e: unknown) => void;
          PopStateEvent: new (type: string) => unknown;
        };
        g.history.pushState({}, '', path);
        g.dispatchEvent(new g.PopStateEvent('popstate'));
      }, to);
    };

    const allSerious: string[] = [];

    for (const r of QA_ROUTES) {
      await test.step(`Route ${r.path}`, async () => {
        await navigateSpa(r.path);
        const title = page.getByRole('heading', { name: r.heading, level: 1 });
        await expect(title).toBeVisible();

        for (const theme of THEMES) {
          await page.evaluate((t) => {
            const g = globalThis as unknown as {
              localStorage: { setItem: (k: string, v: string) => void };
              document: { documentElement: { dataset: Record<string, string> } };
            };
            g.localStorage.setItem('pb-theme', t);
            g.document.documentElement.dataset.theme = t;
          }, theme);

          // Quét axe WCAG 2 A/AA trên desktop cho cả giao diện sáng và tối
          await page.setViewportSize({ width: 1440, height: 900 });
          await waitForVisualSettling(page);
          const fontSize = await title.evaluate((element) => {
            const browser = globalThis as unknown as {
              getComputedStyle: (element: unknown) => { fontSize: string };
            };
            return Number.parseFloat(browser.getComputedStyle(element).fontSize);
          });
          const detail = ['dataset-detail', 'import-mapping', 'import-errors', 'role-form'].includes(r.slug);
          expect(fontSize).toBeLessThanOrEqual(detail ? 30 : 24);
          await expect(page.getByRole('navigation', { name: 'Vị trí hiện tại' })).toHaveCount(detail ? 1 : 0);
          const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
          const serious = violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map(
              (v) =>
                `${r.path} [${theme}] ${v.id}: ${v.help} → ${v.nodes.map((n) => `${n.target.join(' ')} (${n.failureSummary})`).join(' | ')}`,
            );
          allSerious.push(...serious);

          for (const vp of VIEWPORTS) {
            await page.setViewportSize({ width: vp.width, height: vp.height });
            const overflow = await page.evaluate(() => {
              const g = globalThis as unknown as {
                document: { documentElement: { scrollWidth: number } };
                innerWidth: number;
              };
              return g.document.documentElement.scrollWidth > g.innerWidth;
            });
            expect(overflow, `Overflow ngang tại ${r.path} (${vp.name}, ${theme})`).toBe(false);

            // Chụp screenshot đại diện ở desktop/tablet/mobile cho các màn hình chính
            if (
              [
                'dashboard',
                'datasets',
                'dataset-detail',
                'import-mapping',
                'import-errors',
                'analysis',
                'reports',
                'kpi-targets',
                'users',
                'roles',
                'role-form',
                'audit',
                'profile',
                'sessions',
              ].includes(r.slug) &&
              (vp.name === 'desktop-1440' || vp.name === 'mobile-390' || r.slug === 'dashboard')
            ) {
              await page.screenshot({
                path: `${OUT_DIR}/${r.slug}-${vp.name}-${theme}.png`,
                fullPage: true,
              });
            }
          }
        }
      });
    }

    // Kiểm tra và chụp các trạng thái trống (Empty States) và Popup/Dialog thực tế
    await test.step('Empty states, Notification Popover & AssignRolesDialog', async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(() => {
        const g = globalThis as unknown as {
          localStorage: { setItem: (k: string, v: string) => void };
          document: { documentElement: { dataset: Record<string, string> } };
        };
        g.localStorage.setItem('pb-theme', 'dark');
        g.document.documentElement.dataset.theme = 'dark';
      });

      // 1. Trạng thái trống khi chưa chọn phiên ở /analysis
      await navigateSpa('/analysis');
      await expect(page.getByText('Chọn một phiên phân tích')).toBeVisible();
      await page.screenshot({ path: `${OUT_DIR}/analysis-empty-desktop-1440-dark.png`, fullPage: true });

      // 2. Popover chuông thông báo mở trên /dashboard
      await navigateSpa('/dashboard');
      await expect(page.getByRole('heading', { name: 'Tổng quan', level: 1 })).toBeVisible();
      await page
        .getByRole('button', { name: /Thông báo/ })
        .first()
        .click();
      await expect(page.getByRole('dialog', { name: 'Thông báo' })).toBeVisible();
      await page.screenshot({
        path: `${OUT_DIR}/notification-popover-desktop-1440-dark.png`,
        fullPage: false,
      });
      await page.keyboard.press('Escape');

      // 3. Dialog Gán vai trò mở trên /admin/users
      await navigateSpa('/admin/users');
      await expect(page.getByRole('heading', { name: 'Thành viên', level: 1 })).toBeVisible();
      await page.getByRole('button', { name: 'Gán vai trò' }).first().click();
      await expect(page.getByRole('dialog', { name: 'Gán vai trò' })).toBeVisible();
      await page.screenshot({
        path: `${OUT_DIR}/assign-roles-dialog-desktop-1440-dark.png`,
        fullPage: false,
      });
      await page.keyboard.press('Escape');
    });

    // Kiểm tra và chụp màn hình cổng xác thực OAuth 2.0 PKCE (/callback khi từ chối/lỗi xác thực)
    await test.step('Auth Gateway /callback error screen & Identity Login Preview', async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await navigateSpa('/callback?error=access_denied');
      await expect(page.getByRole('heading', { name: 'Đăng nhập không thành công', level: 1 })).toBeVisible();
      for (const theme of THEMES) {
        await page.evaluate((t) => {
          const g = globalThis as unknown as {
            localStorage: { setItem: (k: string, v: string) => void };
            document: { documentElement: { dataset: Record<string, string> } };
          };
          g.localStorage.setItem('pb-theme', t);
          g.document.documentElement.dataset.theme = t;
        }, theme);
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
        const serious = violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `/callback [${theme}] ${v.id}: ${v.help}`);
        allSerious.push(...serious);
        await page.screenshot({
          path: `${OUT_DIR}/auth-gateway-desktop-1440-${theme}.png`,
          fullPage: true,
        });
      }

      // Bản mẫu độc lập, trình duyệt không gửi thông tin đăng nhập.
      const previewHtml = readFileSync(join(process.cwd(), 'docs/identity-redesign-preview.html'));
      await page.route(`${APP_ORIGIN}/__identity-preview`, (route) =>
        route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: previewHtml }),
      );
      const [art] = await Promise.all([
        page.waitForResponse(`${APP_ORIGIN}/identity-art.jpg`),
        page.goto(`${APP_ORIGIN}/__identity-preview`),
      ]);
      expect(art.ok()).toBe(true);
      expect(art.headers()['content-type']).toBe('image/jpeg');
      await expect(page.locator('form')).toHaveCount(0);
      for (const theme of THEMES) {
        await page.evaluate((t) => {
          const g = globalThis as unknown as {
            document: { documentElement: { dataset: Record<string, string> } };
          };
          g.document.documentElement.dataset.theme = t;
        }, theme);
        for (const fragment of ['login', 'invalid', 'invite']) {
          await page.goto(`${APP_ORIGIN}/__identity-preview#${fragment}`);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await page.setViewportSize({ width: 1440, height: 900 });
          const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
          allSerious.push(
            ...violations
              .filter((v) => v.impact === 'serious' || v.impact === 'critical')
              .map((v) => `Identity preview ${fragment} [${theme}] ${v.id}: ${v.help}`),
          );
          for (const vp of VIEWPORTS) {
            await page.setViewportSize({ width: vp.width, height: vp.height });
            const overflow = await page.evaluate(() => {
              const browser = globalThis as unknown as {
                document: { documentElement: { scrollWidth: number } };
                innerWidth: number;
              };
              return browser.document.documentElement.scrollWidth > browser.innerWidth;
            });
            expect(overflow, `Tràn ngang ở bản mẫu ${fragment} (${vp.name}, ${theme})`).toBe(false);
            await page.screenshot({
              path: `${OUT_DIR}/identity-preview-${fragment}-${vp.name}-${theme}.png`,
              fullPage: true,
            });
          }
        }
        await page.goto(`${APP_ORIGIN}/__identity-preview#login`);
        await page.getByRole('link', { name: 'Lời mời' }).focus();
        await page.keyboard.press('Tab');
        const email = page.getByLabel('Email', { exact: true }).filter({ visible: true });
        await expect(email).toBeFocused();
        await expect(email).toHaveCSS('outline-style', 'solid');
        await page.screenshot({ path: `${OUT_DIR}/identity-preview-focus-mobile-${theme}.png` });
      }
    });

    expect(allSerious).toEqual([]);
    expect(csp).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('tài khoản chưa có dữ liệu có đường dẫn nhập rõ ràng ở mọi viewport và theme', async ({ page }) => {
    mkdirSync(OUT_DIR, { recursive: true });
    await installMockStack(page, true);
    const csp = collectCspViolations(page);
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto(`${APP_ORIGIN}/dashboard`);
    await expect(page.getByText('Chưa có dữ liệu để phân tích')).toBeVisible();

    for (const [href, title, action, slug] of [
      ['/dashboard', 'Tổng quan', 'Tải dữ liệu lên', 'dashboard-empty'],
      ['/datasets', 'Dữ liệu', 'Tạo dataset', 'datasets-empty'],
    ] as const) {
      if (!page.url().endsWith(href)) await page.getByRole('link', { name: 'Tải dữ liệu lên' }).click();
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      await expect(
        page.getByRole(slug === 'dashboard-empty' ? 'link' : 'button', { name: action }).first(),
      ).toBeVisible();
      for (const theme of THEMES) {
        await page.evaluate((value) => {
          const browser = globalThis as unknown as {
            document: { documentElement: { dataset: Record<string, string> } };
          };
          browser.document.documentElement.dataset.theme = value;
        }, theme);
        for (const vp of VIEWPORTS) {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          const documentWidth = await page.evaluate(() => {
            const browser = globalThis as unknown as {
              document: { documentElement: { scrollWidth: number } };
            };
            return browser.document.documentElement.scrollWidth;
          });
          expect(documentWidth).toBeLessThanOrEqual(vp.width);
          await page.screenshot({ path: `${OUT_DIR}/${slug}-${vp.name}-${theme}.png`, fullPage: true });
        }
      }
    }
    expect(pageErrors).toEqual([]);
    expect(csp).toEqual([]);
  });

  test('bảng xem trước 100 dòng cuộn nội bộ, giữ ngày giao dịch và báo khi bộ lọc không khớp', async ({
    page,
  }) => {
    mkdirSync(OUT_DIR, { recursive: true });
    await installMockStack(page, false, true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP_ORIGIN}/datasets/d1`);
    const preview = page.getByRole('region', { name: 'Bảng xem trước dữ liệu' });
    await expect(preview.getByRole('row')).toHaveCount(101);
    await preview.scrollIntoViewIfNeeded();
    const dimensions = await preview.evaluate((element) => {
      const box = element as unknown as {
        clientHeight: number;
        scrollHeight: number;
        clientWidth: number;
        scrollWidth: number;
        scrollLeft: number;
        scrollTop: number;
      };
      box.scrollLeft = 200;
      box.scrollTop = 300;
      return {
        clientHeight: box.clientHeight,
        scrollHeight: box.scrollHeight,
        left: box.scrollLeft,
        top: box.scrollTop,
      };
    });
    expect(dimensions.clientHeight).toBeLessThan(480);
    expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight);
    expect(dimensions.left).toBeGreaterThan(0);
    expect(dimensions.top).toBeGreaterThan(0);
    await expect(preview.getByRole('columnheader', { name: 'Ngày', exact: true })).toHaveCSS(
      'position',
      'sticky',
    );
    await preview.screenshot({ path: `${OUT_DIR}/dataset-dense-mobile-390.png` });

    const filter = page.getByRole('searchbox', { name: 'Lọc dòng xem trước' });
    await filter.fill('Dòng kiểm thử 100');
    await expect(preview.getByRole('row')).toHaveCount(2);
    await filter.fill('Không khớp dữ liệu');
    await expect(page.getByText('Không có dòng nào khớp với bộ lọc.')).toBeVisible();
  });

  test('đối chiếu KPI, chọn kỳ báo cáo và mở xác nhận thu hồi trong dark mode', async ({ page }) => {
    mkdirSync(OUT_DIR, { recursive: true });
    await installMockStack(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${APP_ORIGIN}/kpi-targets`);
    await page.getByRole('button', { name: 'Đối chiếu thực tế tháng' }).click();
    await expect(page.getByRole('progressbar', { name: 'Tiến độ Doanh thu' })).toBeVisible();
    await page.getByLabel('Lợi nhuận gộp', { exact: true }).fill('100000000000');
    await expect(page.getByText('Chưa đạt', { exact: true })).toBeVisible();
    await page.evaluate(() => {
      const browser = globalThis as unknown as {
        document: { documentElement: { dataset: Record<string, string> } };
      };
      browser.document.documentElement.dataset.theme = 'dark';
    });
    await waitForVisualSettling(page);
    await page.screenshot({ path: `${OUT_DIR}/kpi-comparison-dark.png`, fullPage: true });

    await page.getByRole('link', { name: 'Báo cáo', exact: true }).click();
    const from = page.getByLabel('Từ ngày', { exact: true });
    await expect(page.getByRole('button', { name: 'Mở lịch từ ngày' })).toBeVisible();
    await from.fill('2026-07-01');
    await expect(from).toHaveValue('2026-07-01');
    await page.getByRole('link', { name: 'Phiên đăng nhập', exact: true }).click();
    await page.getByRole('button', { name: 'Thu hồi', exact: true }).first().click();
    await expect(page.getByRole('dialog', { name: 'Thu hồi phiên đăng nhập?' })).toBeVisible();
    await page.screenshot({ path: `${OUT_DIR}/session-revoke-dark.png` });
  });

  test('các hàng KPI chỉ đổi nền khi hover hoặc focus, tách bản nháp khỏi trạng thái mục tiêu', async ({
    page,
  }) => {
    mkdirSync(OUT_DIR, { recursive: true });
    await installMockStack(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const backgroundOf = (row: Locator) =>
      row.evaluate((element) => {
        const browser = globalThis as unknown as {
          getComputedStyle: (element: unknown) => { backgroundColor: string };
        };
        return browser.getComputedStyle(element).backgroundColor;
      });

    for (const theme of THEMES) {
      await test.step(theme, async () => {
        await page.goto(`${APP_ORIGIN}/kpi-targets`);
        await page.mouse.move(0, 0);
        const revenue = page.getByRole('group', { name: 'Mục tiêu Doanh thu', exact: true });
        const gross = page.getByRole('group', { name: 'Mục tiêu Lợi nhuận gộp', exact: true });
        const orders = page.getByRole('group', { name: 'Mục tiêu Số đơn', exact: true });
        const units = page.getByRole('group', { name: 'Mục tiêu Số lượng bán', exact: true });
        const revenueInput = revenue.getByRole('spinbutton');
        const grossInput = gross.getByRole('spinbutton');
        await expect(revenueInput).toHaveValue('35000000000');
        await page.evaluate((value) => {
          const browser = globalThis as unknown as {
            document: { documentElement: { dataset: Record<string, string> } };
          };
          browser.document.documentElement.dataset.theme = value;
        }, theme);
        await expect(revenueInput).not.toBeFocused();
        await expect(units.getByText('Chưa đặt', { exact: true })).toBeVisible();
        await expect(revenue.getByText('Đã đặt mục tiêu', { exact: true })).toBeVisible();
        await waitForVisualSettling(page);
        const base = await backgroundOf(units);
        for (const row of [revenue, gross, orders]) {
          await expect(row).toHaveCSS('background-color', base);
          await expect(row).toHaveCSS('box-shadow', 'none');
        }
        await page.screenshot({ path: `${OUT_DIR}/kpi-idle-${theme}.png`, fullPage: true });

        await gross.hover();
        await waitForVisualSettling(page);
        const hover = await backgroundOf(gross);
        expect(hover).not.toBe(base);
        await expect(revenue).toHaveCSS('background-color', base);
        await expect(grossInput).not.toBeFocused();
        await page.screenshot({ path: `${OUT_DIR}/kpi-hover-${theme}.png`, fullPage: true });

        await page.getByRole('button', { name: 'Đối chiếu thực tế tháng' }).click();
        await expect(revenue.getByText('Đạt mục tiêu', { exact: true })).toBeVisible();
        await revenueInput.focus();
        await page.keyboard.press('Tab');
        await expect(grossInput).toBeFocused();
        await waitForVisualSettling(page);
        const focus = await backgroundOf(gross);
        expect(focus).not.toBe(base);
        expect(focus).not.toBe(hover);
        await expect(gross.getByText('Chưa lưu', { exact: true })).toHaveCount(0);

        await grossInput.clear();
        await expect(gross.getByText('Xóa khi lưu', { exact: true })).toBeVisible();
        await grossInput.fill('100000000000');
        await expect(gross.getByText('Đã đặt mục tiêu', { exact: true })).toBeVisible();
        await expect(gross.getByText('Chưa lưu', { exact: true })).toBeVisible();
        await expect(gross.getByText('Chưa đạt', { exact: true })).toBeVisible();
        await expect(gross.getByText('So với mục tiêu chưa lưu', { exact: false })).toBeVisible();
        await waitForVisualSettling(page);
        await page.screenshot({ path: `${OUT_DIR}/kpi-edit-${theme}.png`, fullPage: true });

        await page.keyboard.press('Tab');
        await expect(orders.getByRole('spinbutton')).toBeFocused();
        await expect(gross).toHaveCSS('background-color', base);
        await expect(gross.getByText('Chưa lưu', { exact: true })).toBeVisible();
        await grossInput.fill('11500000000');
        await expect(gross.getByText('Chưa lưu', { exact: true })).toHaveCount(0);
        await expect(gross.getByText('Đạt mục tiêu', { exact: true })).toBeVisible();
      });
    }
  });

  test('lịch dùng được bằng bàn phím và bảng xu hướng không kéo giãn doanh thu', async ({ page }) => {
    mkdirSync(OUT_DIR, { recursive: true });
    await installMockStack(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${APP_ORIGIN}/dashboard`);
    const revenue = page.getByRole('region', { name: 'Doanh thu', exact: true });
    await expect(revenue).toBeVisible();
    const cardHeight = (await revenue.boundingBox())!.height;
    await page.getByText('Xem bảng số liệu', { exact: true }).first().click();
    await expect(page.getByRole('region', { name: 'Bảng số liệu: Doanh thu theo tháng' })).toBeVisible();
    expect((await revenue.boundingBox())!.height).toBe(cardHeight);
    await page.screenshot({ path: `${OUT_DIR}/dashboard-expanded-1440.png`, fullPage: true });

    await page.getByRole('button', { name: 'Mở lịch từ ngày' }).click();
    const calendar = page.getByRole('dialog', { name: 'Mở lịch từ ngày' });
    await expect(calendar.getByRole('grid')).toBeVisible();
    await expect(calendar.getByRole('button', { name: 'Tháng trước' })).toBeDisabled();
    await calendar.screenshot({ path: `${OUT_DIR}/date-picker-1440.png` });
    await page.keyboard.press('ArrowRight');
    await expect(calendar.locator('tbody button:focus')).toHaveText('2');
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Từ ngày', { exact: true })).toHaveValue('2026-01-02');
    await expect(page.getByRole('button', { name: 'Mở lịch từ ngày' })).toBeFocused();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      const browser = globalThis as unknown as {
        document: { documentElement: { dataset: Record<string, string> } };
      };
      browser.document.documentElement.dataset.theme = 'dark';
    });
    await page.getByRole('button', { name: 'Mở lịch từ ngày' }).click();
    await expect(calendar.getByRole('grid')).toBeVisible();
    await calendar.screenshot({ path: `${OUT_DIR}/date-picker-mobile-390-dark.png` });
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('link', { name: 'Mục tiêu KPI', exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Chọn tháng theo dõi' }).click();
    const monthPicker = page.getByRole('dialog', { name: 'Chọn tháng theo dõi' });
    const calendarYear = monthPicker.getByRole('combobox', { name: 'Năm trên lịch' });
    const year = Number(await calendarYear.inputValue());
    await expect(monthPicker.getByRole('button', { name: 'Tháng 3', exact: true })).toBeVisible();
    await monthPicker.screenshot({ path: `${OUT_DIR}/month-picker-390.png` });
    await monthPicker.getByRole('button', { name: 'Năm trước' }).click();
    await expect(calendarYear).toHaveValue(String(year - 1));
    await monthPicker.getByRole('button', { name: 'Tháng 3', exact: true }).click();
    await expect(page.getByLabel('Tháng', { exact: true })).toHaveValue(`${year - 1}-03`);
  });
});
