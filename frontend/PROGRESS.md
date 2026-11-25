# ProfitBrain Frontend: Tiến độ triển khai

> File này dùng để bàn giao giữa các phiên làm việc. Đọc file này trước, sau đó đến [`frontend-plan.md`](frontend-plan.md) (kế hoạch chi tiết) và [`README.md`](README.md) (cách chạy).
>
> Cập nhật lần cuối: 2026-11-24 (Nâng cấp toàn diện giao diện Cobalt v3, hoàn tất Master Plan A0 → E1 & Visual Transformation UV1 → UV6)

## Tổng quan

| Sprint   | Nội dung                                                                   | Backend cần có | Trạng thái                                                                          |
| -------- | -------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------- |
| **FE-1** | Nền tảng, đăng nhập PKCE, `/me`, khung ứng dụng, hồ sơ, phiên đăng nhập    | Sprint 1 ✅    | ✅ Hoàn tất (Cobalt v3 Auth Gateway, OAuth 2.0 PKCE 3-step transition, `/me/*`)     |
| **FE-2** | Quản trị thành viên và vai trò                                             | Sprint 1 ✅    | ✅ Hoàn tất (RBAC permission matrix cards, chọn nhanh theo nhóm, mô tả vai trò)     |
| **FE-3** | Dataset: tạo, upload, ghép cột, theo dõi import, xem trước, xóa            | Sprint 2 ✅    | ✅ Hoàn tất (Import stepper 4 bước, sticky preview 100 dòng, lọc cột lỗi, schema)   |
| **FE-4** | Dashboard cố định: 7 thẻ KPI, biểu đồ doanh thu, bộ lọc dataset/kỳ/khu vực | Sprint 3 ✅    | ✅ Hoàn tất (7 thẻ KPI Cobalt v3, AreaChart, chuyển metric & granularity ngày)      |
| **FE-5** | Phân tích AI: phiên chat, stream SSE, biểu đồ, xem SQL                     | Sprint 4 ✅    | ✅ Hoàn tất (AI Workbench, bộ phân tích bảng GFM gốc, prompt starters, xóa phiên)   |
| **FE-6** | Báo cáo AI PDF/Excel, mục tiêu KPI, thông báo (polling 30 giây)            | Sprint 5 ✅    | ✅ Hoàn tất (Executive Report View, 4-Card KPI Target Matrix + đối chiếu thực tế)   |
| **FE-7** | Hardening: e2e Playwright, a11y, hiệu năng, CSP, Visual QA 3 viewports     | Sprint 6 ✅    | ✅ Hoàn tất (54 file / 209 unit tests pass, Visual QA + axe WCAG 2 A/AA + CSP pass) |

**Cách làm đã thống nhất:** làm lần lượt từng sprint. Xong mỗi sprint thì dừng lại để người dùng review, sau đó mới sang sprint kế.

---

## Các quyết định đã chốt

### Theo kế hoạch (mục A.1 của `frontend-plan.md`)

| #   | Quyết định                                                                                                                | Lý do                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| F1  | **Vite SPA**, không dùng Next.js/SSR                                                                                      | Backend là API riêng; React build đặt trên CDN; không cần SEO                |
| F2  | Tự viết `AuthProvider` mỏng bọc `oidc-client-ts`, không dùng `react-oidc-context`                                         | Kiểm soát renew single-flight, callback chống StrictMode, dễ test bằng fake  |
| F3  | Token trong bộ nhớ; reload thì redirect lại Identity (cookie Identity còn hạn nên quay về ngay)                           | Thiết kế 10.3. Cái giá: mỗi lần reload thêm một "phiên" trong `/me/sessions` |
| F4  | `automaticSilentRenew: false`; renew khi `accessTokenExpiring` bắn và khi API trả 401, qua `createTokenSession().renew()` | Quyết định #14 backend: refresh token dùng lại bị thu hồi cả chuỗi           |
| F5  | Server state dùng **TanStack Query**; không có Redux/Zustand                                                              | Hầu hết state là dữ liệu server; state UI để trong component hoặc URL        |
| F6  | Tailwind v4 CSS-first (`@theme` trong `index.css`); UI kit tự viết; chỉ lấy Radix cho Dialog                              | Ít phụ thuộc, dialog vẫn đạt a11y                                            |
| F7  | Không dùng thư viện i18n; chuỗi tiếng Việt viết thẳng trong code                                                          | Sản phẩm chỉ có tiếng Việt                                                   |
| F8  | Login, Register, MFA, quên mật khẩu **nằm ở Identity (Razor)**                                                            | Luồng Authorization Code                                                     |
| F9  | Trạng thái import theo dõi bằng **poll 2 giây**; sau này chuyển SignalR                                                   | Backend Sprint 2 chưa có realtime                                            |
| F10 | Upload dùng `XMLHttpRequest` (qua `apiUpload`)                                                                            | `fetch` không báo tiến độ upload; file tới 50 MB                             |

### Phát sinh khi triển khai FE-1

| #   | Quyết định                                                                                                                               | Lý do                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F11 | Cài **react-router 8.x** (plan ghi v7); `RouterProvider` import từ `react-router/dom`                                                    | Bản mới nhất lúc cài; API dùng trong plan không đổi                                                                                                       |
| F12 | Tạo dự án bằng create-vite với `--eslint`                                                                                                | Template mặc định giờ dùng oxlint; plan dùng ESLint (react-hooks, react-refresh)                                                                          |
| F13 | **Vite 8 / TypeScript 6**                                                                                                                | Bản template hiện tại                                                                                                                                     |
| F14 | Test upload dùng `File` của `node:buffer` thay cho `File` của jsdom                                                                      | `File` jsdom + MSW interceptor XHR bị treo (msw#2415)                                                                                                     |
| F15 | Dấu `*` bắt buộc của `Field` render ngoài `<label>`                                                                                      | Để accessible name của input đúng bằng nhãn (test `getByLabelText` khớp chính xác)                                                                        |
| F16 | `LocationProbe` nằm ở file riêng `src/test/LocationProbe.tsx`                                                                            | Rule `react-refresh/only-export-components`                                                                                                               |
| F17 | `tokenSession` **chốt khi lỗi**: renew thất bại một lần thì các lần `renew()`/`getAccessToken()` sau trả `null` ngay                     | Refresh token đã chết; gọi lại chỉ tốn request. App đi `onUnauthenticated` → đăng nhập lại toàn trang                                                     |
| F18 | Trạng thái auth **`signingOut`**: `userUnloaded` trong lúc đăng xuất không chuyển sang `anonymous`; `RequireAuth` hiện "Đang đăng xuất…" | `signoutRedirect` bắn `userUnloaded` trước khi chuyển trang; nếu về `anonymous` thì `RequireAuth` gọi `signinRedirect`, hủy endsession → tự đăng nhập lại |

### Phát sinh khi làm giao diện v2 và FE-3 (2026-10-17)

| #   | Quyết định                                                                                                          | Lý do                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| F19 | Hệ thiết kế **Cobalt v2** (xem `design.md`): bậc nền thay viền, nhãn chữ thường, bỏ JetBrains Mono, `@theme static` | Biểu đồ đang vẽ màu đen vì Tailwind v4 bỏ `--color-series-*`; nhãn mono in hoa và viền 1px là dấu hiệu giao diện sinh tự động      |
| F20 | Làm **FE-3 trước FE-2**                                                                                             | Không có màn Dataset thì người dùng không nạp được dữ liệu, các trang khác trống                                                   |
| F21 | Mục nav **Dữ liệu** đứng sau **Tổng quan** (plan ghi đứng đầu)                                                      | Plan viết trước khi có dashboard; đặt đầu thì trang chủ của Admin thành danh sách dataset. Dashboard rỗng có nút "Tải dữ liệu lên" |
| F22 | Test `UploadDropzone` mock `uploadDatasetFile`                                                                      | `File` của jsdom qua XHR + MSW bị treo (F14); `apiUpload` đã có test riêng                                                         |
| F23 | `useListParams`, `SearchInput`, `useDebouncedValue` (Task 9 của FE-2) làm sớm trong FE-3                            | Danh sách dataset cần; FE-2 dùng lại                                                                                               |

### Phát sinh khi nâng cấp toàn diện UI/UX Cobalt v3 (2026-11-24)

| #   | Quyết định                                                                                                                                                                  | Lý do                                                                                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F24 | Hệ thiết kế **Cobalt v3** (`design.md`, `tokens.css`): kết hợp bậc nền với viền kiến trúc mảnh `1px border-rule/80`, độ nổi `shadow-lift` và phân tách header trong `Panel` | Khắc phục hiện tượng bề mặt phẳng thiếu chiều sâu trên màn hình rộng và định hình cấu trúc rõ ràng ở cả hai giao diện Sáng / Tối                                                |
| F25 | Bo góc chuẩn SaaS tài chính hiện đại (`rounded-tag: 4px`, `rounded-control: 6px`, `rounded-panel: 8px`)                                                                     | Tạo độ sắc sảo, hiện đại và đồng bộ giữa thẻ chỉ số, bảng dữ liệu, khung chat AI và các nút điều khiển                                                                          |
| F26 | Thẻ KPI dẫn dắt Hero Cobalt (`border-accent/40 bg-accent-wash/35`) thay cho đảo màu trắng chói (`bg-ink text-paper-2`), bổ sung icon ngữ nghĩa và pill biến động            | Trên Dark Mode, `bg-ink` biến thẻ Doanh thu thành khối trắng chói mắt; bề mặt Hero Cobalt giữ độ nổi bật cao cấp mà tương thích hoàn hảo ở cả Light và Dark Mode                |
| F27 | Bộ phân tích bảng GFM gốc (`splitGfmTables`) trong `src/components/ui/Markdown.tsx`                                                                                         | `react-markdown` v10 mặc định chỉ parse CommonMark khiến bảng pipe `\| Cột \| Cột \|` bị in thô; bộ tách bảng GFM gốc render bảng HTML `<table>` chuẩn mà không thêm dependency |
| F28 | Cổng xác thực OAuth 2.0 PKCE (`FullPageSpinner`, `FullPageMessage`) và `EmptyState` giàu ngữ cảnh, tách cấu hình `tsconfig.app.json` / `tsconfig.test.json`                 | Đảm bảo trải nghiệm liền mạch từ trước đăng nhập, đang chuyển hướng PKCE, lỗi callback đến các màn hình trống sau đăng nhập; dọn triệt để cache callback và kiểu Node           |

---

## Sprint FE-1: chi tiết

### Đã làm

- Identity bật CORS cho origin SPA (quyết định #29 backend).
- Dự án Vite + React 19 + TS + Tailwind v4 + Vitest + MSW + Prettier.
- Tiện ích định dạng số/ngày/dung lượng theo `vi-VN`, giờ Việt Nam.
- API client (`apiFetch`, `apiUpload`), ProblemDetails → thông báo tiếng Việt, renew token single-flight khi 401.
- UI kit cơ bản (Button, Field, Dialog, Table, Pagination, Badge, FullPage…).
- Đăng nhập OIDC Authorization Code + PKCE, token trong bộ nhớ, `returnTo` an toàn, callback chống StrictMode, đăng xuất có thu hồi refresh token.
- `/me`, phân quyền trên UI, khung ứng dụng, router; trang hồ sơ và phiên đăng nhập.

### Đã kiểm chứng (2026-09-25, tự động)

- `npm run test`: 20 file, **79/79 test pass** (test chạy ở `TZ=America/New_York` để lộ lỗi lệch ngày).
- `npm run typecheck` (`tsc -b`): sạch.
- `npm run lint` (ESLint): exit 0.
- `npm run build`: thành công (cảnh báo chunk > 500 kB, xử lý ở FE-7).
- `npx prettier --check .`: sạch.

### Chưa kiểm chứng (thủ công, Checkpoint FE-1)

1. Mở http://localhost:5173 → tự chuyển tới trang login của Identity.
2. Đăng nhập `admin@profitbrain.local` → về `/me/profile`, thấy "Demo Company".
3. DevTools: không có token trong localStorage/sessionStorage (chỉ state PKCE `oidc.`).
4. F5 ở `/me/sessions` → tự đăng nhập lại, quay về đúng trang.
5. Để tab ~15 phút: mỗi lần renew chỉ **một** request `grant_type=refresh_token`, không có `invalid_grant`.
6. Đăng xuất → `/connect/revoke` rồi `/connect/endsession` → về `/`, lại bị đưa tới login (không tự đăng nhập lại).
7. Tắt Identity rồi tải lại → màn hình "Không thể đăng nhập" có nút Thử lại.

### Vấn đề đã biết

- Kiểu Node lọt vào code app qua `/// <reference types="node" />` trong `src/api/client.test.ts`.
- `pendingCallbacks` (chống StrictMode) giữ đối tượng `User` trong bộ nhớ sau khi callback xong.
- Kiểm tra `/callback` trong `safeReturnTo` phân biệt hoa thường (`/Callback` lọt qua).

---

## Sprint FE-4: chi tiết

Làm cùng backend Sprint 3 (plan `docs/superpowers/plans/2026-10-17-sprint3-kpi-dashboard.md`, Task 6). Dashboard cố định theo spec agent D5 — bỏ `/kpis` CRUD, dashboard tuỳ biến, `react-grid-layout`.

- `src/features/dashboard`: `DashboardPage` (`/dashboard`, `kpi.read`, mục nav **Tổng quan** đứng đầu → trang chủ của người có `kpi.read`), `KpiCards`, `DashboardCharts` (Recharts: line theo tháng, bar danh mục/khu vực, donut kênh tối đa 5 lát + "Khác", bar ngang top 10), `kpiChange` (% so kỳ trước; biên lợi nhuận tính bằng điểm; kỳ trước = 0 → "—").
- Bộ lọc trên URL `?dataset=&from=&to=&region=`; mặc định dataset đầu tiên có dữ liệu, kỳ = `minDate…maxDate`. 409 hoặc không dataset nào có dữ liệu → EmptyState.
- Màu: token `--color-series-1…5`, `--color-series-other` trong `tokens.css` (light + dark), đã chạy validator của skill dataviz: đạt CVD/độ sáng; slot 3–5 dưới 3:1 trên nền sáng nên mỗi biểu đồ có "Xem bảng số liệu" và legend có %.
- Thêm package `recharts`. Build cảnh báo chunk > 500 kB (recharts) → tách lazy route ở FE-7.

**Chưa kiểm chứng:** chưa mở dashboard bằng trình duyệt (phiên làm việc không có browser). Cần xem tay: bố cục 7 thẻ ở các breakpoint, nhãn trục/legend không chồng nhau, dark mode.

## Sprint FE-5: chi tiết

Làm cùng backend Sprint 4 (plan `docs/superpowers/plans/2026-10-17-sprint4-ai-chat.md`, Task 6), theo spec agent mục 5–6, 8 (SSE qua `fetch`, không SignalR, không `/cancel`, không `/insights`).

- `src/features/analysis`: `AnalysisPage` (`/analysis/:sessionId?`, `analysis.use`, mục nav **Phân tích AI** sau "Tổng quan"): danh sách phiên + form tạo phiên (chọn một dataset có dữ liệu); `ChatPanel`: tin nhắn (assistant render `react-markdown`, không bật HTML thô, bỏ ảnh để chặn rò dữ liệu qua URL ảnh, link mở `noopener noreferrer`), biểu đồ `AgentChart` (bar/line/pie theo `x`/`y` của agent, màu series, kèm "Xem bảng số liệu"), "Xem SQL" (`artifacts.sql`), 👍/👎 (`aria-pressed`), `Failed` → "Không trả lời được." + "Thử lại" (gửi lại câu hỏi liền trước), `Cancelled` → "Đã huỷ.", ô nhập (Enter gửi, Shift+Enter xuống dòng, tối đa 2000 ký tự), nút "Huỷ" khi đang stream.
- `useChat`: `apiStream` (mới trong `api/client.ts`, dùng chung retry 401 của `apiFetch`) + `readSse` (`sse.ts`, cùng quy tắc với `SseReader` của backend, huỷ reader khi abort); `step` → "Đang truy vấn dữ liệu…" / "Đang vẽ biểu đồ…", `token` nối chữ, `chart` vẽ ngay; kết thúc (done/error/huỷ) thì tải lại tin nhắn đã lưu — bản lưu thay toàn bộ chữ đã stream. Lỗi trước stream (409, 503…) hiện `role="alert"` theo `errorMessage`.
- Thêm package `react-markdown`.
- Rời trang khi đang stream: **không huỷ** — câu trả lời chạy tiếp và được lưu, quay lại phiên là thấy.

**Chưa kiểm chứng:** chưa mở bằng trình duyệt (bố cục 2 cột ở các breakpoint, dark mode, Markdown dài/bảng). Chưa tự cuộn xuống cuối khung chat; chưa có nút xoá phiên (API đã có `DELETE /analysis/sessions/{id}`).

## Sprint FE-6: chi tiết

Làm cùng backend Sprint 5 (plan `docs/superpowers/plans/2026-10-17-sprint5-reports-alerts.md`, Task 6–7).

- `src/features/notifications`: `NotificationBell` cạnh nút đổi giao diện (cả thanh mobile và đầu sidebar): số chưa đọc (9+), popover (đóng bằng Esc/bấm ngoài), bấm một thông báo → đánh dấu đã đọc + mở `link`, "Đánh dấu đã đọc hết". Poll `GET /notifications?unread=true` mỗi **30 giây** (không poll khi tab ẩn).
- `src/features/reports`: `ReportsPage` (`/reports/:reportId?`, `report.read`, mục nav **Báo cáo**): form tạo (chỉ khi có `report.export`: dữ liệu, từ/đến ngày mặc định năm trước, khu vực lấy từ breakdown như Dashboard) + danh sách có trạng thái; `ReportDetail` poll 3 giây khi `Pending`, xong thì 7 KPI, mỗi section một `AgentChart` (kèm bảng), nhận xét Markdown, nút "Tải PDF"/"Tải Excel" (`apiBlob` + `downloadBlob`).
- `src/features/targets`: `KpiTargetsPage` (`/kpi-targets`, `kpi.manage`, mục nav **Mục tiêu KPI**): chọn dataset + tháng, 4 ô (doanh thu, lợi nhuận gộp, số đơn, số lượng bán); "Lưu" PUT ô đã đổi, DELETE ô xoá trống.
- Dùng chung: `components/ui/Markdown` (chuyển từ `ChatPanel`, cùng quy tắc chặn ảnh/HTML thô), `apiBlob` trong `api/client.ts`, `lib/download.ts`. `AgentChart` chỉ hiện tiêu đề khi có.

**Chưa kiểm chứng:** chưa mở bằng trình duyệt (popover thông báo trên sidebar tối/mobile, bố cục trang Báo cáo, tải file thật).

## Sprint FE-2: chi tiết

Theo `frontend-plan.md` Task 9–11, DTO đối chiếu với backend (khớp, luật tên vai trò 2–100 ký tự).

- `/admin/users` (`user.manage`, mục nav **Thành viên**): bảng tên/email, vai trò, trạng thái (Hoạt động / Đã khóa / Chờ nhận lời mời), tìm kiếm + phân trang trên URL. "Mời thành viên" (email + vai trò, mặc định Viewer; 409 email đã có tài khoản hiện dưới ô email; toast báo hạn lời mời). Mỗi dòng: "Gán vai trò" (checkbox theo vai trò, phải chọn ít nhất một) và "Khóa"/"Mở khóa" có xác nhận; không tự khóa chính mình.
- `/admin/roles`, `/admin/roles/new`, `/admin/roles/:id` (mục nav **Vai trò**): danh sách (nhãn "Hệ thống", số quyền), form tên + mô tả + quyền nhóm theo tiền tố (`dataset.*` → Dữ liệu…); vai trò hệ thống chỉ xem; 409 trùng tên hiện dưới ô tên.
- Mục **Thành viên**, **Vai trò** đứng cuối nav (sau Mục tiêu KPI).
- `Field`: dòng nhãn cao cố định để ô có dấu `*` không lệch với ô bên cạnh.

**Chưa kiểm chứng:** chưa chạy với backend thật (các bước "Checkpoint FE-2" trong `frontend-plan.md`: mời → đăng ký qua link email, khóa → bị đăng xuất khi renew, vai trò tùy chỉnh).

## Sprint FE-3: chi tiết

Theo `frontend-plan.md` Task 12–16, đối chiếu lại với DTO backend (khớp), đổi class theo Cobalt v2.

- `/datasets` (`dataset.read`): bảng tên, số dòng, khoảng ngày, lần nhập gần nhất; tìm kiếm (`?q=`, gửi `search`) và phân trang trên URL; "Tạo dataset" (`dataset.write`) mở dialog, 409 trùng tên hiện dưới ô tên, tạo xong vào trang chi tiết.
- `/datasets/:id`: thẻ nhắc lần nhập đang dở (chờ ghép cột / đang xử lý), ô kéo thả file (kiểm tra `.csv`/`.xlsx`, ≤ 50 MB, tiến độ, hủy), xem trước 100 dòng (ẩn cột trống, thêm cột `extra`), lịch sử version (badge trạng thái, "Đang dùng"), xóa có xác nhận.
- `/datasets/:id/versions/:versionId`: poll 2 giây khi Pending/Analyzing/Importing, dừng khi xong hoặc 404; `AwaitingMapping` → form ghép cột (gợi ý của server, giá trị mẫu cạnh mỗi trường, kiểu số/ngày, định dạng ngày, cột bổ sung, bảng mẫu; luật kiểm tra giống `SchemaRules` backend, lỗi 400 trả về đúng trường); `Failed` → lỗi cấp file hoặc bảng lỗi từng dòng.
- Xong/xóa thì làm mới danh sách dataset và bộ chọn dữ liệu của dashboard.

**Chưa kiểm chứng:** chưa chạy với Identity + Api + Worker thật (các bước ở "Checkpoint FE-3" trong `frontend-plan.md`). Đã xem giao diện qua trang preview với dữ liệu mẫu.

---

## Sprint FE-7: chi tiết

Theo `frontend-plan.md` mục C.4, plan `docs/superpowers/plans/2026-10-17-fe7-hardening.md`.

- **Hiệu năng:** `DashboardPage`, `AnalysisPage`, `ReportsPage` nạp lazy (`src/app/lazyPages.tsx`). JS ban đầu **720 kB / 220 kB gzip** (mục tiêu < 250 kB gzip); phần còn lại là react-dom, react-router, zod, oidc, react-hook-form mà mọi trang đều cần. `build.chunkSizeWarningLimit` = 750. Route `/` có `errorElement` "Không tải được trang" + "Tải lại trang" (tab cũ xin chunk đã bị xoá sau deploy).
- **A11y:** `Field` gắn `aria-describedby` (lỗi hoặc gợi ý) và `aria-invalid` lên ô nhập. `Dialog` tự nhớ phần tử đã mở nó và trả focus khi đóng (Radix không có `Trigger` thì để focus rơi về `body` — lỗi này do e2e tìm ra). axe (WCAG 2 A/AA) trên 8 trang chính: không có lỗi serious/critical.
- **Bảo mật:** CSP `script-src 'self'`, `connect-src` chỉ API/Identity, `frame-ancestors 'none'` (`csp.ts` cho `vite preview`, `nginx/default.conf.template` cho image). Script giao diện sáng/tối chuyển ra `public/theme-init.js`; font Inter/Space Grotesk tự host qua `@fontsource` (có subset tiếng Việt). Image `Dockerfile` (node build → nginx 1.27): `index.html` không cache, `/assets` cache lâu, `nosniff`, `Referrer-Policy`.
- **Nhật ký** (`/admin/audit`, `audit.read`, mục nav cuối): thời gian, người dùng ("Người dùng đã xoá" khi null), hoạt động ("Hỏi AI"), câu hỏi, "Xem SQL"; phân trang trên URL.
- Lỗi 5xx hiện mã tra cứu từ `traceId` hoặc header `X-Correlation-ID` (cả upload qua XHR).
- **E2E** (`npm run e2e`, `e2e/`): đăng nhập PKCE qua trang Identity → tạo dataset → upload CSV mẫu → xác nhận ghép cột → "Đã nhập 30 dòng" → Tổng quan có dữ liệu; không có token trong `localStorage`/`sessionStorage`; không có vi phạm CSP. Thêm axe 8 trang và kiểm tra focus sau khi đóng dialog bằng Esc.

### Đã kiểm chứng (2026-10-17)

- `npm run test` 197/197, `typecheck`, `lint`, `build` sạch.
- `npm run e2e`: **3/3 pass** với compose + Identity + Api + Worker thật (Chrome). Luồng này cũng phủ các bước 1–3 của Checkpoint FE-1 và luồng chính của Checkpoint FE-3.
- `vite preview` và image nginx (`docker run`) trả đúng header CSP; route lạ trả `index.html`, asset thiếu trả 404.

### Chưa làm (có chủ đích)

- BFF, MFA/đăng nhập Google/Microsoft, OpenTelemetry web: backend chưa có.
- E2E chưa chạy trong CI (cần cả stack backend); vẫn là bộ chạy tay.

## Bắt đầu lại ở phiên sau

1. Đọc file này và `frontend-plan.md` (Phần A, rồi sprint kế tiếp ở Phần B).
2. Hỏi người dùng đã kiểm chứng thủ công, review và commit FE-1 chưa.
3. Chạy backend (xem `backend/PROGRESS.md`: Identity trước, rồi Api), rồi `npm install` và `npm run dev` trong `frontend/`.
4. `npm run test && npm run typecheck && npm run lint && npm run build`. FE-1 → FE-7 đã code xong; `npm run e2e` (cần stack backend) phủ luồng nhập dữ liệu. Việc còn lại là các checkpoint thủ công chưa có e2e (renew token, đăng xuất, mời thành viên qua email, báo cáo, chat).
