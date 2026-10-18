# FE-7 Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Siết frontend trước khi chạy thật: lazy route + bundle ban đầu < 250 KB gzip, a11y cho form, CSP + tự host font, trang Nhật ký audit, e2e Playwright + axe với backend thật; kèm hai mục backend còn để lại của Sprint 6.

**Architecture:** Mọi thay đổi nằm trong khuôn sẵn có: route trong `src/app/router.tsx`, feature mới ở `src/features/audit` theo mẫu `features/users`, request qua `apiFetch`. CSP định nghĩa một lần trong `frontend/csp.ts` (dùng cho `vite preview` mà e2e chạy) và chép nguyên văn vào template nginx của image triển khai. E2E là bộ chạy tay (`npm run e2e`) với stack dev đang chạy, giống `loadtest/`.

**Tech Stack:** React 19, React Router 8, Vite 8, Vitest + MSW, Playwright (`@playwright/test`, `@axe-core/playwright`), `@fontsource-variable/inter`, `@fontsource/space-grotesk`, nginx 1.27-alpine; backend .NET 9.

**Spec:** `frontend/frontend-plan.md` mục **C.4 FE-7: Hardening**; các mục "Vấn đề đã biết" trong `frontend/PROGRESS.md`; mục "Để lại" của `docs/superpowers/plans/2026-10-17-sprint6-hardening.md`.

## Global Constraints

- Mục tiêu JS ban đầu < 250 KB gzip (đo bằng số gzip mà `vite build` in ra cho chunk entry + các chunk nó import tĩnh).
- Lazy-load ít nhất `analysis`, `reports`, `dashboard` bằng `React.lazy`.
- CSP: `script-src 'self'`, `connect-src` chỉ Identity/API, `frame-ancestors 'none'`; font tự host (không còn `fonts.googleapis.com`).
- A11y: `@axe-core/playwright` cho các trang chính; focus trở về nút mở sau khi đóng dialog.
- E2E: login PKCE → tạo dataset → upload → mapping → Ready → dashboard; token không nằm trong `localStorage`/`sessionStorage`.
- Không làm: BFF, MFA/đăng nhập Google, OpenTelemetry web (backend chưa có; spec ghi "nếu backend làm" / "có thể").
- Chữ giao diện tiếng Việt, theo `frontend/design.md` (Cobalt v2). Commit conventional bằng tiếng Anh, không có trailer `Co-Authored-By`. Không push.
- Không đụng `.gitignore` gốc và `docs/` (trừ file plan này).

## Review Focus

1. Sau khi deploy bản mới, tab cũ tải chunk lazy đã bị xoá (404 / `Failed to fetch dynamically imported module`) → người dùng phải thấy "Không tải được trang" + nút "Tải lại trang", không phải trang trắng hay trang lỗi mặc định của React Router. Test ở Task 3.
2. CSP chặn thứ chỉ chạy lúc runtime (script giao diện sáng/tối inline, style inline của Recharts/sonner, request token/metadata OIDC) → e2e ghi nhận mọi `securitypolicyviolation` và fail nếu có. Test ở Task 6.
3. `Field` bọc `Select`/`Input` tự viết: `aria-describedby`/`aria-invalid` phải tới được thẻ `<select>`/`<input>` thật, không dừng ở component. Test ở Task 2.
4. Bản ghi audit có `userEmail = null` (user đã xoá) hoặc `metadata` thiếu `question`/`sql` (action khác sau này) → hiện "—"/ẩn nút SQL, không crash. Test ở Task 4.
5. Lỗi 5xx không có `traceId` nhưng có header `X-Correlation-ID` (lỗi từ middleware/proxy) → thông báo vẫn có mã tra cứu. Test ở Task 2.

---

### Task 1: Backend — lộ `Retry-After` qua CORS, thứ tự ổn định cho audit

**Files:**
- Modify: `backend/src/ProfitBrain.Api/Program.cs:58-62` (`WithExposedHeaders`)
- Modify: `backend/src/ProfitBrain.Application/Audit/AuditFeatures.cs` (`OrderByDescending(a => a.CreatedAt)`)
- Test: `backend/tests/ProfitBrain.IntegrationTests/` — thêm vào `ChatRateLimitTests` và `AuditTests`

**Interfaces:**
- Produces: response cross-origin có `Access-Control-Expose-Headers` chứa `Retry-After` (frontend `toApiError` đọc được); `GET /audit-logs` sắp `created_at DESC, id DESC`.

- [ ] **Step 1: Viết test lỗi**
  - `Cors_exposes_retry_after`: gửi request có `Origin` nằm trong `Cors:AllowedOrigins` của `ApiFactory` (thêm `http://localhost:5173` vào settings test nếu chưa có), assert header `Access-Control-Expose-Headers` chứa `Retry-After`.
  - `Audit_logs_with_same_timestamp_are_ordered_by_id_desc`: seed 3 `AuditLog` cùng `CreatedAt`, gọi `GET /audit-logs`, assert thứ tự Id = các Id sắp giảm dần (so sánh như Postgres: `uuid` so theo byte → dùng `Guid` tạo bằng `Guid.Parse("00000000-0000-0000-0000-00000000000{n}")`).
- [ ] **Step 2: Chạy** `dotnet test backend/tests/ProfitBrain.IntegrationTests --filter "Cors_exposes_retry_after|Audit_logs_with_same_timestamp"` — Expected: FAIL cả hai (test thứ hai có thể pass ngẫu nhiên nếu Postgres tình cờ trả đúng thứ tự; khi đó seed theo thứ tự Id tăng để buộc RED).
- [ ] **Step 3: Sửa** — `.WithExposedHeaders(RequestContextLoggingMiddleware.HeaderName, HeaderNames.RetryAfter)`; thêm `.ThenByDescending(a => a.Id)`.
- [ ] **Step 4: Chạy lại** — Expected: PASS; rồi `dotnet test backend/ProfitBrain.sln` toàn bộ xanh.
- [ ] **Step 5: Commit** `fix(backend): expose Retry-After to the SPA; stable audit log paging`; cập nhật dòng "Để lại" tương ứng trong `backend/PROGRESS.md`.

### Task 2: A11y của `Field` và mã tra cứu cho lỗi 5xx

**Files:**
- Modify: `frontend/src/components/ui/Field.tsx`, `frontend/src/api/errors.ts`
- Test: `frontend/src/components/ui/Field.test.tsx`, `frontend/src/api/errors.test.ts`

**Interfaces:**
- Produces: `Field` gắn `aria-describedby="<htmlFor>-error"` (khi có lỗi) hoặc `"<htmlFor>-hint"` (khi có hint) và `aria-invalid={true}` khi có lỗi lên **phần tử con duy nhất** bằng `cloneElement` (nếu `children` không phải một element hợp lệ thì để nguyên). `ApiError` có thêm `readonly correlationId?: string` (từ header `X-Correlation-ID`, `toApiError` đọc).

- [ ] **Step 1: Viết test lỗi**
  - `Field`: render `<Field label="Vai trò" htmlFor="role" error="Bắt buộc"><Select id="role">…</Select></Field>` → `getByLabelText('Vai trò')` có `aria-invalid="true"` và accessible description `'Bắt buộc'` (`toHaveAccessibleDescription`). Cùng test với `Input` + `hint` → description bằng hint, không có `aria-invalid`.
  - `errors`: `toApiError(new Response('', { status: 502, headers: { 'X-Correlation-ID': 'abc123' } }))` → `errorMessage` = `'Lỗi hệ thống (mã tra cứu: abc123).'`; khi có cả `traceId` thì ưu tiên `traceId`.
- [ ] **Step 2: Chạy** `npx vitest run src/components/ui/Field.test.tsx src/api/errors.test.ts` — Expected: FAIL ở các assertion mới.
- [ ] **Step 3: Sửa** `Field` (id cho `<p>` lỗi/hint; nếu `Input`/`Select` chưa chuyển `...props` xuống thẻ thật thì sửa luôn) và `errors.ts` (`problem.traceId ?? err.correlationId`).
- [ ] **Step 4: Chạy** `npm run test && npm run typecheck && npm run lint` — Expected: xanh.
- [ ] **Step 5: Commit** `feat(frontend): describe field errors to assistive tech; show correlation id on 5xx`.

### Task 3: Lazy route và lỗi tải chunk

**Files:**
- Modify: `frontend/src/app/router.tsx`
- Create: `frontend/src/components/layout/RouteError.tsx`
- Test: `frontend/src/app/router.test.tsx`

**Interfaces:**
- Produces: `DashboardPage`, `AnalysisPage`, `ReportsPage` (và `ImportVersionPage`, `DatasetDetailPage` nếu chúng kéo theo chunk lớn — quyết định theo số đo ở Step 4) nạp bằng `lazy(() => import('…').then((m) => ({ default: m.X })))`, bọc `<Suspense fallback={<Spinner />}>`. Route `/` có `errorElement: <RouteError />`: tiêu đề "Không tải được trang", nút "Tải lại trang" gọi `window.location.reload()`.

- [ ] **Step 1: Viết test lỗi** trong `router.test.tsx`, dùng `createMemoryRouter` với một route con có `lazy` component reject (`Promise.reject(new TypeError('Failed to fetch dynamically imported module'))`) và `errorElement: <RouteError />` → `findByRole('heading', { name: 'Không tải được trang' })`, `getByRole('button', { name: 'Tải lại trang' })`. Thêm test: `createMemoryRouter(appRoutes, { initialEntries: ['/dashboard'] })` với fake auth của `src/test` → trang Tổng quan hiện ra (`findByRole('heading', { name: 'Tổng quan' })`).
- [ ] **Step 2: Chạy** `npx vitest run src/app/router.test.tsx` — Expected: FAIL (`RouteError` chưa có).
- [ ] **Step 3: Cài đặt** `RouteError` (dùng `FullPage`/`EmptyState` có sẵn) và lazy route.
- [ ] **Step 4: Đo** `npm run build` — Expected: không còn cảnh báo chunk > 500 kB; tổng gzip của entry `index-*.js` + chunk nó import tĩnh < 250 KB (ghi số vào `frontend/PROGRESS.md`). Nếu vượt, lazy thêm trang theo Interfaces.
- [ ] **Step 5: Chạy** `npm run test && npm run typecheck && npm run lint`; **Commit** `perf(frontend): lazy-load heavy routes; recover from stale chunks`.

### Task 4: Trang Nhật ký audit

**Files:**
- Create: `frontend/src/features/audit/types.ts`, `api.ts`, `AuditLogsPage.tsx`, `AuditLogsPage.test.tsx`
- Modify: `frontend/src/components/layout/nav.ts` (+ `nav.test.ts`), `frontend/src/app/router.tsx`

**Interfaces:**
- Consumes: `GET /audit-logs?page=&pageSize=` → `PagedResult<AuditLog>`; `AuditLog = { id; userId: string | null; userEmail: string | null; action: string; entityType: string | null; entityId: string | null; metadata: Record<string, unknown>; createdAt: string }`. Metadata của `analysis.query`: `{ session_id, dataset_ids, question, sql }`.
- Produces: route `admin/audit` (`RequirePermission` `Permissions.AuditRead`); mục nav cuối `{ to: '/admin/audit', label: 'Nhật ký', icon: ScrollText, permission: Permissions.AuditRead }`; `AUDIT_PAGE_SIZE = 20`, `auditKeys`.

- [ ] **Step 1: Viết test lỗi** (mẫu `UsersPage.test.tsx`):
  - `hiện câu hỏi, người hỏi và SQL`: 1 bản ghi `analysis.query` → thấy `'Hỏi AI'` (nhãn của action; action lạ hiện nguyên chuỗi), email, câu hỏi, thời gian `formatDateTime`; bấm "Xem SQL" → thấy SQL trong `<pre>`.
  - `user đã xoá và metadata thiếu`: `userEmail: null`, `metadata: {}`, `action: 'dataset.delete'` → thấy `'Người dùng đã xoá'`, `'dataset.delete'`, `'—'`; không có nút "Xem SQL".
  - `phân trang trên URL`: 25 bản ghi tổng → `'Trang 1/2 · 25 mục'`; bấm trang sau → request có `page=2`.
  - Rỗng → EmptyState `'Chưa có hoạt động nào'`.
  - `nav.test.ts`: quyền `audit.read` → mục `'Nhật ký'` đứng cuối.
- [ ] **Step 2: Chạy** `npx vitest run src/features/audit src/components/layout/nav.test.ts` — Expected: FAIL (module chưa có).
- [ ] **Step 3: Cài đặt** — `PageHeader` "Nhật ký" + mô tả "Các câu hỏi AI đã chạy trên dữ liệu của tổ chức, kèm SQL."; bảng: Thời gian, Người dùng, Hoạt động, Nội dung (câu hỏi, cắt bằng `line-clamp-2`), "Xem SQL" dùng `<details>`/`<summary>`; `useListParams` cho `page` (không có ô tìm kiếm — backend không hỗ trợ).
- [ ] **Step 4: Chạy** `npm run test && npm run typecheck && npm run lint` — Expected: xanh.
- [ ] **Step 5: Commit** `feat(frontend): audit log page`.

### Task 5: CSP và font tự host

**Files:**
- Create: `frontend/csp.ts` (+ `frontend/csp.test.ts`), `frontend/public/theme-init.js`, `frontend/Dockerfile`, `frontend/.dockerignore`, `frontend/nginx/default.conf.template`
- Modify: `frontend/index.html`, `frontend/src/main.tsx`, `frontend/vite.config.ts` (`preview.headers`, `test.include` nếu cần), `frontend/package.json`, `frontend/README.md`

**Interfaces:**
- Produces: `contentSecurityPolicy(connectOrigins: string[]): string` trả đúng chuỗi
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' <origins cách nhau bởi dấu cách>; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`
  — không có `frame-src`: `src/auth/oidc.ts` tắt `automaticSilentRenew`, renew bằng refresh token qua `fetch`, không iframe. `'unsafe-inline'` cho style là bắt buộc vì Recharts/sonner gắn style inline; script thì không.
- `vite preview` gửi header `Content-Security-Policy` = `contentSecurityPolicy([origin(VITE_API_BASE_URL), origin(VITE_OIDC_AUTHORITY)])` (đọc bằng `loadEnv`).
- Image: `docker build -t profitbrain-frontend frontend --build-arg VITE_...=…`; nginx đọc `API_ORIGIN`, `IDENTITY_ORIGIN` qua cơ chế `/etc/nginx/templates/*.template` của image chính thức; template chép đúng chuỗi CSP trên với comment `# Giữ khớp frontend/csp.ts`, kèm `X-Content-Type-Options nosniff`, `Referrer-Policy strict-origin-when-cross-origin`, `try_files $uri /index.html`, `Cache-Control: public, max-age=31536000, immutable` cho `/assets/`, `no-cache` cho `index.html`.

- [ ] **Step 1: Viết test lỗi** `csp.test.ts`: chuỗi đúng nguyên văn với `['https://api.test', 'https://auth.test']`; `script-src` không chứa `'unsafe-inline'`.
- [ ] **Step 2: Chạy** `npx vitest run csp.test.ts` — Expected: FAIL (module chưa có). (Nếu `vitest` chỉ include `src/**`, mở rộng `test.include` thêm `csp.test.ts`.)
- [ ] **Step 3: Cài đặt** `csp.ts`; chuyển script giao diện ở `index.html` sang `public/theme-init.js` (`<script src="/theme-init.js"></script>`, vẫn chặn trước khi vẽ, giữ khoá `pb-theme`); bỏ 3 thẻ Google Fonts, cài `@fontsource-variable/inter` và `@fontsource/space-grotesk`, import trong `main.tsx` (`@fontsource-variable/inter`, `@fontsource/space-grotesk/500.css`, `/600.css` — các file này có subset tiếng Việt); đổi `--font-sans` thành `'Inter Variable', 'Inter', …` trong `tokens.css`; viết Dockerfile (stage `node:22-alpine` chạy `npm ci && npm run build` với các `ARG VITE_*`, stage `nginx:1.27-alpine`) và template.
- [ ] **Step 4: Kiểm chứng** `npm run test && npm run typecheck && npm run lint && npm run build`; `npx vite preview --port 5173` rồi `curl -sI http://localhost:5173/ | grep -i content-security-policy` — Expected: header đúng chuỗi. `docker build` image và `docker run -p 8080:80 -e API_ORIGIN=https://localhost:5002 -e IDENTITY_ORIGIN=https://localhost:5001` → `curl -sI http://localhost:8080/datasets` có CSP và trả 200 (SPA fallback). Nếu Docker không chạy được trên máy, ghi lại "chưa kiểm chứng" trong PROGRESS thay vì bỏ qua lặng lẽ.
- [ ] **Step 5: Commit** `feat(frontend): CSP, self-hosted fonts and an nginx image`; README thêm mục triển khai (biến build và runtime).

### Task 6: E2E Playwright + axe với backend thật

**Files:**
- Create: `frontend/playwright.config.ts`, `frontend/e2e/env.ts`, `frontend/e2e/login.ts`, `frontend/e2e/import-flow.spec.ts`, `frontend/e2e/a11y.spec.ts`, `frontend/e2e/sample-sales.csv`
- Modify: `frontend/package.json` (`"e2e": "playwright test"`, devDeps `@playwright/test`, `@axe-core/playwright`), `frontend/eslint.config.js`/`tsconfig.node.json` nếu cần để lint/typecheck phủ `e2e/`, `vite.config.ts` (`test.exclude` thêm `e2e/**`), `frontend/README.md`, `frontend/PROGRESS.md`

**Interfaces:**
- Consumes: CSP header từ `vite preview` (Task 5), trang Nhật ký (Task 4), nhãn `Field` (Task 2).
- `playwright.config.ts`: `webServer: { command: 'npm run build && npx vite preview --port 5173 --strictPort', url: 'http://localhost:5173', reuseExistingServer: true }` (redirect URI đăng ký ở Identity là `http://localhost:5173/callback`); `use: { baseURL: 'http://localhost:5173', ignoreHTTPSErrors: true, channel: 'chrome' }` (dùng Chrome đã cài; nếu không có thì `npx playwright install chromium` và bỏ `channel`); `workers: 1`.
- `e2e/env.ts`: `adminEmail` = `ADMIN_EMAIL` hoặc `admin@profitbrain.local`; `adminPassword` = `Seed__AdminPassword` đọc từ `backend/.env` (tách dòng `KEY=VALUE`, không thêm thư viện dotenv); thiếu thì throw với hướng dẫn.
- `e2e/login.ts`: `login(page)` mở `/`, điền form Identity (nhãn email/mật khẩu của trang Razor), chờ về app (`/dashboard` hoặc trang chủ theo quyền).
- `sample-sales.csv`: tiêu đề `Ngày giao dịch,Doanh thu,Khu vực,Kênh bán` (khớp nhãn trong `DatasetFields` để `MappingSuggester` tự gợi ý), ~30 dòng trải 3 tháng, 2 khu vực.

- [ ] **Step 1: Viết** `import-flow.spec.ts` — `test('đăng nhập, nhập dữ liệu và xem tổng quan')`:
  - gắn `page.on('console')` + `page.addInitScript` lắng nghe `securitypolicyviolation` vào `window.__csp`; cuối test assert `[]`.
  - tạo dataset tên `E2E <Date.now()>` → trang chi tiết → `setInputFiles` file mẫu → trang version ở `AwaitingMapping` → "Ngày giao dịch" và "Doanh thu" đã được gợi ý → xác nhận → chờ badge "Sẵn sàng" (timeout 60 s; tên badge lấy từ `status.ts`).
  - mở `/dashboard?dataset=<id>` → thẻ Doanh thu hiện số khác "—".
  - `page.evaluate` gom mọi key + value của `localStorage` và `sessionStorage`: không chuỗi nào chứa `access_token`, `refresh_token` hay khớp `/eyJ[\w-]+\.[\w-]+\./` (JWT).
- [ ] **Step 2: Viết** `a11y.spec.ts`:
  - với từng đường dẫn `/dashboard`, `/datasets`, `/analysis`, `/reports`, `/kpi-targets`, `/admin/users`, `/admin/roles`, `/admin/audit`: `new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()` → không có violation `impact` `serious` hoặc `critical` (in danh sách khi fail).
  - `focus quay lại nút sau khi đóng dialog`: `/admin/users`, Tab tới "Mời thành viên", Enter → dialog mở, focus nằm trong dialog; Escape → `expect(page.getByRole('button', { name: 'Mời thành viên' })).toBeFocused()`.
- [ ] **Step 3: Chạy** với stack dev đang chạy (infra docker-compose, Identity, Api, Worker theo `backend/README.md`): `npm run e2e` — Expected lần đầu: có thể FAIL vì violation axe hoặc CSP thật. Sửa nguyên nhân ở component (không tắt rule axe, không nới CSP trừ khi chứng minh được là cần và ghi Ruling), chạy lại tới khi xanh.
- [ ] **Step 4: Chạy** `npm run test && npm run typecheck && npm run lint && npm run build` — Expected: xanh (vitest không quét `e2e/`).
- [ ] **Step 5: Tài liệu + commit** — README: mục "E2E" (điều kiện, lệnh, biến). `frontend/PROGRESS.md`: FE-7 ✅, số đo bundle, kết quả e2e/axe, xoá các mục "Vấn đề đã biết" đã xử lý (a11y field, chunk > 500 kB), ghi rõ thứ chưa làm (BFF, MFA/Google, OTel web). Commit `test(frontend): Playwright e2e import flow and axe checks against the real stack`.
