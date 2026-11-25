# ProfitBrain Frontend — Audit & Master Implementation Plan

> **Tài liệu điều phối thực thi Frontend.** Mọi milestone từ Phase A đến Phase E bám sát tài liệu này, [`design.md`](design.md), [`PROGRESS.md`](PROGRESS.md) (F1–F23) và [`frontend-plan.md`](frontend-plan.md).
>
> Cập nhật lần cuối: 2026-11-23 (Giai đoạn 0 & Giai đoạn 1 — Khảo sát, Audit toàn diện & Lập Master Plan).

---

## 0. Kết quả Khảo sát Baseline (Giai đoạn 0)

### 0.1. Trạng thái Git & Nhánh

- **Nhánh chính thức phát triển Frontend:** `feat/frontend` (Baseline HEAD: `1ed856a perf(frontend): lazy-load every page so forms libs leave the entry chunk`).
- **Working tree:** Chỉ có 1 file thay đổi ngoài phạm vi Frontend là `M backend/global.json` (đổi SDK 9.0.305 → 9.0.203 cho máy local). Tuyệt đối không stage hoặc commit file này.
- **Cấu hình Git trên Windows:** Cần `git config --global --add safe.directory "D:/Đồ Án 1/ProfitBrain"` (hoặc truyền `-c safe.directory="D:/Đồ Án 1/ProfitBrain"`).

### 0.2. Kết quả Baseline Quality Gates (Chạy thực tế ngày 2026-11-23)

| Gate                       | Lệnh                                     | Kết quả        | Chi tiết                                                                                                                                                     |
| -------------------------- | ---------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Typecheck**              | `npm run typecheck` (`tsc -b`)           | ✅ PASS        | 0 lỗi, sạch hoàn toàn.                                                                                                                                       |
| **Lint**                   | `npm run lint` (`eslint .`)              | ✅ PASS        | Exit code 0, 0 warning/error.                                                                                                                                |
| **Unit / Component Tests** | `npm run test` (`vitest run`)            | ✅ PASS        | **50/50 test files, 197/197 tests pass** (61.03s).                                                                                                           |
| **Production Build**       | `npm run build` (`tsc -b && vite build`) | ✅ PASS        | Build trong 2.27s. Entry JS `index.js`: **445.68 kB / 134.55 kB gzip** (dưới ngưỡng 250 kB gzip). CSS: `45.94 kB / 9.38 kB gzip`.                            |
| **Prettier**               | `npx prettier --check .`                 | ⚠️ WARN (CRLF) | Báo 191 file do Git checkout CRLF trên Windows trong khi Prettier mặc định `endOfLine: "lf"`. Khi chạy với `--end-of-line auto` thì **100% file đạt chuẩn**. |

### 0.3. Xác minh khả năng chạy ứng dụng & Kiểm thử Browser trong Antigravity

1. **Kiểm tra dịch vụ đang lắng nghe (Ports):** Tại thời điểm khảo sát, các cổng `5432` (Postgres), `5001` (Identity), `5002` (Api), `5173` (Vite) chưa được bật trên host (`Test-NetConnection` trả về `False`).
2. **Đặc thù Sandbox trên Windows:**
   - Tiến trình chạy trong sandbox của `run_command` không kết nối trực tiếp tới named pipe của Docker Engine (`npipe:////./pipe/docker_engine`) và server khởi chạy trong một lệnh sandbox chỉ truy cập được trong chính lệnh đó (Quy tắc #8 của Terminal Sandbox).
   - **Giải pháp thực thi & kiểm chứng Visual QA trong Antigravity:**
     - **Chế độ 1 (Full-stack E2E + Real Backend):** Người dùng bật `.\run-all.ps1` ở cửa sổ PowerShell ngoài (hoặc cấp quyền chạy `BypassSandbox: true` khi cần bật/kiểm tra stack). Khi các cổng `5001`, `5002`, `5173` mở trên host, sử dụng **Browser Subagent** hoặc **Playwright (`npm run e2e`)** để duyệt ứng dụng thật, đăng nhập PKCE, thao tác và chụp screenshot.
     - **Chế độ 2 (Self-contained Visual QA Harness trong cùng 1 lệnh):** Viết spec Playwright `e2e/visual-qa.spec.ts` chạy cùng `vite preview` (hoặc dev server) trong một lệnh duy nhất, kết hợp mock OIDC/API cho các trạng thái edge-case (loading, empty, error 400/403/404/409/429/500/503, dữ liệu lớn) để chụp tự động toàn bộ **14 routes × 3 viewports (1440px, 768px, 390px) × 2 themes (light, dark)** vào `frontend/test-results/visual/` rồi dùng `read_file` đọc trực tiếp từng ảnh PNG để phân tích lỗi thị giác.

---

## 1. Bản đồ Inventory Toàn bộ Frontend & Đối chiếu Backend Contract

### 1.1. Bảng Inventory các Route, Màn hình, Quyền và Trạng thái

| Route                                                  | Component chính                                                         | Quyền cần                                            | Nguồn dữ liệu (API Endpoint)                                                                                                                                                                                          | Loading hiện tại                              | Empty hiện tại                                | Error hiện tại                                                                             | Không có quyền                                                      | Responsive hiện tại                                      | Vấn đề UI/UX phát hiện qua Audit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Phụ thuộc Backend                                                   | Ưu tiên |
| ------------------------------------------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------- |
| `/callback`                                            | `CallbackPage`                                                          | Công khai                                            | Identity `/connect/token`                                                                                                                                                                                             | `FullPageSpinner`                             | N/A                                           | `FullPageMessage` + nút "Đăng nhập lại"                                                    | N/A                                                                 | Tốt (`max-w-md`)                                         | `pendingCallbacks` giữ `User` trong bộ nhớ sau khi xong; `safeReturnTo` kiểm tra `/callback` còn phân biệt hoa thường (`/Callback`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Đầy đủ                                                              | P0      |
| `/`                                                    | `HomeRedirect`                                                          | Đã đăng nhập                                         | `GET /me` (cache)                                                                                                                                                                                                     | Theo `AppShell`                               | N/A                                           | Theo `AppShell`                                                                            | Chuyển về `/me/profile`                                             | N/A                                                      | Hoạt động đúng (chuyển tới route đầu tiên có quyền).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Đầy đủ                                                              | P1      |
| _(App Shell)_                                          | `AppShell` + `NotificationBell` + `ThemeToggle`                         | Đã đăng nhập                                         | `GET /me`, `GET /notifications?unread=true`, `POST /notifications/read-all`, `PUT /notifications/{id}/read`                                                                                                           | `FullPageSpinner`                             | Nav ẩn khi 0 quyền                            | `FullPageMessage` + nút "Thử lại"                                                          | Ẩn mục nav không có quyền                                           | Sidebar `16rem` desktop; thanh top `h-14` mobile         | 1. Chưa có Skip-to-content link.<br>2. Menu mobile mở dạng đẩy toàn bộ `<aside>` xuống trên `<main>` thay vì drawer/overlay có khóa cuộn và đóng bằng `Esc`.<br>3. Sidebar chưa chia nhóm trực quan giữa Phân tích kinh doanh và Quản trị hệ thống.<br>4. Khu vực tài khoản cuối sidebar chưa có avatar viết tắt và trạng thái active rõ.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Đầy đủ                                                              | P0      |
| `/dashboard`                                           | `DashboardPage`, `KpiCards`, `DashboardCharts`                          | `kpi.read`                                           | `GET /datasets?pageSize=100`, `GET /kpis/summary`, `GET /metrics/timeseries`, `GET /metrics/breakdown`, `GET /metrics/top`                                                                                            | `<Spinner />` rời rạc từng khối               | `EmptyState` khi chưa có dataset hoặc 409     | `<p class="text-danger">` trần, không có nút "Thử lại"                                     | `RequirePermission` (`EmptyState`)                                  | Grid 1 → 2 → 4 cột cho KPI; 1 → 2 cột cho chart          | 1. **Thiếu tính năng backend đã có:** Backend hỗ trợ `granularity=day\|month` (tối đa 366 ngày cho `day`) và breakdown theo `customer_segment`, nhưng FE đang khóa cứng `month` và bỏ qua `customer_segment`.<br>2. **Chart chỉ vẽ Doanh thu:** `MetricRowDto` trả cả `revenue`, `grossProfit`, `orders`, nhưng chart chỉ vẽ 1 đường/cột `revenue`, không cho chuyển metric hoặc xem song song Doanh thu vs Lợi nhuận gộp.<br>3. **So sánh المục tiêu KPI:** Người dùng đặt mục tiêu ở `/kpi-targets` nhưng trên Dashboard không hiển thị tiến độ đạt mục tiêu.<br>4. **Bộ lọc trần:** 4 ô lọc đặt trần không có `Panel`/toolbar, không có preset kỳ nhanh (Tháng này, Quý này, Năm nay, Toàn kỳ) và nút "Đặt lại".<br>5. **Loading & Error:** Dùng `<Spinner />` làm nhảy chiều cao trang; lỗi API chỉ hiện dòng chữ đỏ không có nút `refetch()`.<br>6. **Thẻ KPI:** Chưa có tooltip giải thích công thức tính (Biên LN gộp, AOV...). | Backend đã có sẵn `granularity=day` và `dimension=customer_segment` | P0      |
| `/datasets`                                            | `DatasetsPage`, `CreateDatasetDialog`                                   | `dataset.read` (`dataset.write` để tạo)              | `GET /datasets`, `POST /datasets`                                                                                                                                                                                     | `<Spinner />` trần                            | `EmptyState` (phân biệt có/không có `search`) | Khối `bg-danger-wash`, thiếu nút "Thử lại"                                                 | `RequirePermission`; ẩn nút "Tạo dataset" nếu thiếu `dataset.write` | Bảng cuộn ngang cơ bản                                   | 1. `PageHeader` chưa có dải `stats` tổng quan (Tổng số dataset, Dataset sẵn sàng).<br>2. Bảng danh sách chưa hiển thị trạng thái dữ liệu bằng Badge (Đã có dữ liệu vs Chưa nhập) và chưa có cột hành động nhanh ("Xem chi tiết").<br>3. Loading dùng spinner thay vì Table Skeleton.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Đầy đủ                                                              | P0      |
| `/datasets/:id`                                        | `DatasetDetailPage`, `UploadDropzone`, `PreviewTable`, `VersionHistory` | `dataset.read` (`dataset.write` cho upload/xóa)      | `GET /datasets/{id}`, `POST /datasets/{id}/uploads`, `GET /datasets/{id}/preview`, `GET /datasets/{id}/versions`, `DELETE /datasets/{id}`                                                                             | `<Spinner />` trần                            | `EmptyState` khi preview rỗng                 | `<p class="text-danger">` trần                                                             | Ẩn upload & nút xóa khi thiếu `dataset.write`                       | Các section xếp dọc `space-y-12`                         | 1. **Thiếu thông tin tổng quan trên Header:** `PageHeader` chưa hiển thị `stats` (Số dòng hiện hành, Khoảng ngày dữ liệu, Lần cập nhật cuối) dù có thể lấy từ version hiện hành/summary.<br>2. **Thiếu xem/sửa Schema đã lưu:** `DatasetDto` trả về `schema` đã lưu và backend có `PUT /datasets/{id}/schema`, nhưng UI chưa hiển thị cấu hình ghép cột hiện tại của dataset.<br>3. `PreviewTable` có thể tới 11+ cột và 100 dòng nhưng chưa có khung giới hạn chiều cao `max-h` kèm sticky header, khiến trang kéo dài hàng ngàn pixel.                                                                                                                                                                                                                                                                                                                                                                                               | Backend đã có `PUT /datasets/{id}/schema`                           | P1      |
| `/datasets/:id/versions/:versionId`                    | `ImportVersionPage`, `MappingForm`, `ErrorReport`                       | `dataset.read` (`dataset.write` để xác nhận mapping) | `GET /datasets/{id}/versions/{vid}`, `GET /datasets/fields`, `POST /datasets/{id}/versions/{vid}/mapping`                                                                                                             | `<Spinner />` + khối `role="status"` khi poll | N/A                                           | Khối `bg-danger-wash` hoặc `ErrorReport`                                                   | Banner cảnh báo khi thiếu `dataset.write`                           | Form 2 cột trên `sm:`                                    | 1. Chưa có thanh tiến trình bước (Stepper: Tải file → Phân tích cột → Ghép cột → Nhập dữ liệu → Hoàn tất) để người dùng hiểu mình đang ở bước nào.<br>2. Khi `Ready`, thẻ thông báo chỉ có link "Xem dữ liệu", nên có thêm CTA chuyển thẳng sang "Xem Tổng quan" hoặc "Phân tích với AI" với dataset này.<br>3. Bảng `ErrorReport` (tối đa 1000 dòng lỗi) chưa có lọc/tìm nhanh theo cột hoặc giới hạn chiều cao có sticky header.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Đầy đủ                                                              | P1      |
| `/analysis/:sessionId?`                                | `AnalysisPage`, `ChatPanel`, `AgentChart`                               | `analysis.use`                                       | `GET /analysis/sessions`, `POST /analysis/sessions`, `DELETE /analysis/sessions/{id}`, `GET /analysis/sessions/{id}/messages`, `POST /analysis/sessions/{id}/messages` (SSE), `POST /analysis/messages/{id}/feedback` | `<Spinner />`                                 | `EmptyState` khi chưa chọn phiên              | `<p role="alert">`                                                                         | `RequirePermission`                                                 | Grid 2 cột `280px_1fr` trên `lg:`; trên mobile xếp chồng | 1. **Thiếu Xóa phiên chat:** Backend đã có `DELETE /analysis/sessions/{id}` nhưng UI hoàn toàn chưa có nút xóa phiên kèm `ConfirmDialog`.<br>2. **Thiếu đặt tiêu đề / hiển thị ngày phiên:** `POST /analysis/sessions` nhận `title` tùy chọn và trả `lastActivityAt`, nhưng UI chưa hiển thị thời gian hoạt động của phiên trong danh sách.<br>3. **Thiếu Auto-scroll:** Khi gửi tin nhắn hoặc khi AI đang stream SSE, khung chat không tự cuộn xuống cuối.<br>4. **Thiếu gợi ý câu hỏi mẫu (Prompt starters):** Khi phiên chat mới tạo (0 tin nhắn), khung phải trống trơn, không có các chip câu hỏi gợi ý để bấm hỏi ngay.<br>5. **Thiếu bộ đếm ký tự & copy SQL:** Ô nhập giới hạn 2000 ký tự nhưng không hiển thị `x/2000`; khối `<pre>` Xem SQL chưa có nút "Sao chép SQL".<br>6. **Markdown Table:** Bảng rộng trong câu trả lời AI chưa được bọc `overflow-x-auto` và định dạng đường kẻ giống `Table` hệ thống.               | Backend đã có `DELETE /analysis/sessions/{id}`                      | P0      |
| `/reports/:reportId?`                                  | `ReportsPage`, `ReportDetail`                                           | `report.read` (`report.export` để tạo & tải file)    | `GET /reports`, `POST /reports`, `GET /reports/{id}`, `GET /reports/{id}/download?format=pdf\|xlsx`                                                                                                                   | `<Spinner />`                                 | `EmptyState` khi chưa chọn báo cáo            | `<p role="alert">`                                                                         | Ẩn form tạo & nút tải file khi thiếu `report.export`                | Grid `280px_1fr` trên `lg:`                              | 1. Form tạo báo cáo đặt trần ở cột trái (chưa bọc `Panel`), chưa kiểm tra lỗi `from > to` ở client trước khi gửi.<br>2. Khi đổi dataset trong `NewReportForm`, khoảng ngày đang cố định là năm ngoái (`lastYear-01-01`..`lastYear-12-31`) thay vì tự động lấy `minDate`..`maxDate` của dataset được chọn (dễ dẫn tới tạo báo cáo vào kỳ không có dữ liệu).<br>3. Danh sách báo cáo bên trái chưa hiện khu vực (`region`) và thời điểm tạo (`createdAt`).<br>4. Trạng thái `Pending` chỉ có 1 dòng chữ nhỏ với spinner, cần một khối trạng thái trang trọng hơn giải thích các bước AI đang tổng hợp.                                                                                                                                                                                                                                                                                                                                   | Đầy đủ                                                              | P1      |
| `/kpi-targets`                                         | `KpiTargetsPage`                                                        | `kpi.manage`                                         | `GET /datasets?pageSize=100`, `GET /kpi-targets`, `PUT /kpi-targets`, `DELETE /kpi-targets/{id}`                                                                                                                      | `<Spinner />`                                 | Disable select khi chưa có dataset            | `<p role="alert">`                                                                         | `RequirePermission`                                                 | Form 2 cột trong `Panel`                                 | 1. Khi chưa có dataset nào sẵn sàng, trang hiện form bị disable trống trải thay vì `EmptyState` dẫn sang trang tải dữ liệu.<br>2. Chưa hiển thị kết quả thực tế của tháng đang chọn (gọi `useKpiSummary` cho tháng đó) cạnh ô mục tiêu để người quản lý có cơ sở đặt mục tiêu và thấy ngay % tiến độ đạt được.<br>3. Khi chưa sửa ô nào, nút "Lưu" vẫn bật; nếu gõ số `<= 0` cần báo lỗi rõ ở field thay vì chỉ dựa vào HTML5 `min=1`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Đầy đủ                                                              | P1      |
| `/admin/users`                                         | `UsersPage`, `InviteUserDialog`, `AssignRolesDialog`, `UserActions`     | `user.manage`                                        | `GET /users`, `POST /users/invitations`, `PUT /users/{id}/roles`, `PUT /users/{id}/status`                                                                                                                            | `<Spinner />`                                 | `EmptyState` khi tìm không thấy               | Khối `bg-danger-wash`                                                                      | `RequirePermission`                                                 | Bảng cuộn ngang                                          | 1. `PageHeader` chưa có `stats` (Tổng thành viên).<br>2. Danh sách thành viên chưa có avatar chữ viết tắt (`initialsOf`) giống `ProfilePage` để đồng bộ nhận diện.<br>3. Trong `AssignRolesDialog`, mỗi checkbox chỉ hiện tên vai trò (`r.name`), chưa hiện mô tả vai trò (`r.description`) và nhãn "Hệ thống" để người gán biết vai trò đó làm gì.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Đầy đủ                                                              | P1      |
| `/admin/roles`, `/admin/roles/new`, `/admin/roles/:id` | `RolesPage`, `RoleFormPage`                                             | `user.manage`                                        | `GET /roles`, `GET /roles/{id}`, `POST /roles`, `PUT /roles/{id}`, `GET /permissions`                                                                                                                                 | `<Spinner />`                                 | N/A (luôn có 3 role hệ thống)                 | Khối `bg-danger-wash`                                                                      | `RequirePermission`                                                 | Bảng + Form 2 cột                                        | 1. Ở `RoleFormPage`, chưa có nút "Chọn tất cả / Bỏ chọn" cho từng nhóm quyền hoặc toàn bộ quyền, và chưa hiện số lượng quyền đang chọn (`x/11 quyền`).<br>2. Ở `RolesPage`, cột "Quyền" chỉ ghi `x quyền`, có thể hiển thị thêm preview ngắn hoặc thao tác "Xem / Sửa" rõ ràng ở cột cuối.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Đầy đủ                                                              | P2      |
| `/admin/audit`                                         | `AuditLogsPage`                                                         | `audit.read`                                         | `GET /audit-logs?page=&pageSize=&action=`                                                                                                                                                                             | `<Spinner />`                                 | `EmptyState`                                  | Khối `bg-danger-wash`                                                                      | `RequirePermission`                                                 | Bảng 4 cột                                               | 1. **Thiếu bộ lọc Action đã có ở Backend:** `ListAuditLogsQuery` ở backend hỗ trợ tham số `?action=` (ví dụ `analysis.query`), nhưng FE chưa truyền và chưa có bộ lọc hoạt động trên UI.<br>2. Khối SQL trong bảng nhật ký chưa có nút "Sao chép SQL".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Backend đã hỗ trợ `?action=`                                        | P2      |
| `/me/profile`                                          | `ProfilePage`                                                           | Đã đăng nhập                                         | `GET /me`, `PUT /me/profile`                                                                                                                                                                                          | `<Spinner />`                                 | N/A                                           | Toast / field error                                                                        | Mọi user đăng nhập                                                  | Tốt (`max-w-4xl`)                                        | Trang có thiết kế tốt nhất hiện tại (có `stats`, `IdentityCard`, nhóm quyền). Chỉ cần làm mượt trạng thái nút "Lưu thay đổi" (disable khi chưa thay đổi tên) và đồng bộ skeleton.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Đầy đủ                                                              | P2      |
| `/me/sessions`                                         | `SessionsPage`                                                          | Đã đăng nhập                                         | `GET /me/sessions`, `DELETE /me/sessions/{id}`                                                                                                                                                                        | `<Spinner />`                                 | `EmptyState`                                  | Khối lỗi đang còn `border-danger/25 border` (vi phạm nhẹ quy tắc không viền của Cobalt v2) | Mọi user đăng nhập                                                  | Tốt (`max-w-3xl`)                                        | 1. Bỏ class `border border-danger/25` trên khối lỗi để tuân thủ tuyệt đối Cobalt v2.<br>2. Hiển thị rõ phiên mới nhất (vừa đăng nhập) để người dùng tránh thu hồi nhầm phiên hiện tại.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Đầy đủ                                                              | P2      |
| `*` (404) & `errorElement`                             | `NotFoundPage`, `RouteError`, `RequirePermission`                       | Công khai / Đã đăng nhập                             | Không gọi API                                                                                                                                                                                                         | N/A                                           | `EmptyState` / `FullPageMessage`              | N/A                                                                                        | `EmptyState` với `ShieldAlert`                                      | Tốt                                                      | `RequirePermission` khi không có quyền chưa có nút hành động quay về trang chủ (`firstAllowedPath`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Đầy đủ                                                              | P2      |

---

### 1.2. Tổng hợp Đối chiếu Contract API (Frontend ↔ Backend)

1. **Khớp 100% và đã dùng:**
   - `GET /api/v1/me`, `PUT /api/v1/me/profile`, `GET /api/v1/me/sessions`, `DELETE /api/v1/me/sessions/{id}`
   - `GET /api/v1/users`, `POST /api/v1/users/invitations`, `PUT /api/v1/users/{id}/roles`, `PUT /api/v1/users/{id}/status`
   - `GET /api/v1/roles`, `GET /api/v1/roles/{id}`, `POST /api/v1/roles`, `PUT /api/v1/roles/{id}`, `GET /api/v1/permissions`
   - `GET /api/v1/datasets`, `POST /api/v1/datasets`, `GET /api/v1/datasets/{id}`, `DELETE /api/v1/datasets/{id}`, `GET /api/v1/datasets/fields`, `POST /api/v1/datasets/{id}/uploads`, `GET /api/v1/datasets/{id}/versions`, `GET /api/v1/datasets/{id}/versions/{vid}`, `POST /api/v1/datasets/{id}/versions/{vid}/mapping`, `GET /api/v1/datasets/{id}/preview`
   - `GET /api/v1/kpis/summary`, `GET /api/v1/kpi-targets`, `PUT /api/v1/kpi-targets`, `DELETE /api/v1/kpi-targets/{id}`
   - `POST /api/v1/analysis/sessions`, `GET /api/v1/analysis/sessions`, `GET /api/v1/analysis/sessions/{id}/messages`, `POST /api/v1/analysis/sessions/{id}/messages` (SSE), `POST /api/v1/analysis/messages/{id}/feedback`
   - `GET /api/v1/reports`, `POST /api/v1/reports`, `GET /api/v1/reports/{id}`, `GET /api/v1/reports/{id}/download`
   - `GET /api/v1/notifications`, `PUT /api/v1/notifications/{id}/read`, `POST /api/v1/notifications/read-all`
2. **Backend ĐÃ CÓ SẴN nhưng Frontend CHƯA DÙNG (Cơ hội nâng cấp giá trị sản phẩm cực lớn mà không cần sửa backend):**
   - `DELETE /api/v1/analysis/sessions/{id}` (`AnalysisEndpoints.cs:36`): Xóa phiên phân tích AI.
   - `POST /api/v1/analysis/sessions` nhận trường `title` tùy chọn (`CreateAnalysisSessionRequest.Title`).
   - `GET /api/v1/metrics/timeseries` hỗ trợ `granularity=day|month` (`GetTimeseriesQuery.cs:13`, khi khoảng ngày ≤ 366 ngày có thể xem chi tiết theo từng ngày).
   - `GET /api/v1/metrics/breakdown` hỗ trợ `dimension=customer_segment` (`GetBreakdownQuery.cs:68` — Phân khúc khách hàng) bên cạnh `category`, `region`, `channel`, `product_name`.
   - `MetricRowDto` (`MetricsFeatures.cs:10`) trả về đầy đủ 3 chỉ số: `revenue` (Doanh thu), `grossProfit` (Lợi nhuận gộp), `orders` (Số đơn) cho mọi biểu đồ timeseries và breakdown.
   - `PUT /api/v1/datasets/{id}/schema` (`DatasetEndpoints.cs:44`): Xem và cập nhật schema ghép cột mặc định của dataset cho các lần upload tiếp theo.
   - `GET /api/v1/audit-logs` hỗ trợ query param `?action=` (`AuditFeatures.cs:13`) để lọc theo loại hành động.
   - `GET /api/v1/notifications` hỗ trợ `?unread=false` (`NotificationFeatures.cs:20`) để xem cả thông báo đã đọc (50 thông báo gần nhất), trong khi FE hiện chỉ gọi `?unread=true` nên khi bấm đọc xong thông báo biến mất hoàn toàn không xem lại được.
3. **Backend Chưa Hỗ Trợ (Ghi nhận trung thực, không tự bịa):**
   - Không có API đổi tên phiên chat (`PUT /analysis/sessions/{id}`).
   - Không có API xóa báo cáo (`DELETE /reports/{id}`).
   - Không có API hủy lời mời đã gửi hoặc gửi lại email lời mời (`DELETE /users/invitations/{id}`).
   - Không có API xóa vai trò tùy chỉnh (`DELETE /roles/{id}`).
   - Không có API phân trang/lọc dòng trong `GET /datasets/{id}/preview` (backend cố định tối đa 100 dòng đầu).

---

## 2. Phân tích Chi tiết Theo Từng Khu vực (Existing → Missing → Requirements → Steps → AC → Tests)

### 2.1. Hệ thiết kế Cobalt v2+, Tokens, Feedback & Core UI Kit (`src/styles`, `src/components/ui`)

- **Existing:** Hệ token Cobalt v2 (`tokens.css`, `design.md`), phân tầng bằng bậc nền (`paper` → `paper-2` → `paper-3`), không dùng viền 1px quanh card, bo góc vuông vức (`3px`/`4px`), font Space Grotesk + Inter tự host, UI kit 19 component cơ bản.
- **Missing:**
  1. Chưa có `Skeleton` component chuẩn Cobalt (dùng nền `bg-paper-3 animate-pulse rounded-control`) nên mọi màn hình đều dùng `<Spinner />` nhỏ lẻ gây nhảy bố cục (CLS).
  2. Chưa có `ErrorBanner` / `ErrorState` thống nhất có nút "Thử lại" (`onRetry`): nhiều nơi chỉ render `<p role="alert" className="text-danger text-sm">`.
  3. `Table` chưa hỗ trợ `stickyHeader` (cho bảng dài như Preview 100 dòng, ErrorReport 1000 dòng) và chưa có bóng/chỉ báo cuộn ngang trên màn hình hẹp.
  4. Chưa có component `CopyButton` (sao chép SQL vào clipboard kèm phản hồi "Đã chép") và `InfoTooltip` / chú thích ngắn cho thuật ngữ tài chính.
  5. Hai lỗi kỹ thuật đã ghi trong `PROGRESS.md`:
     - `/// <reference types="node" />` trong `src/api/client.test.ts` làm rò kiểu Node.
     - `pendingCallbacks` trong `AuthProvider.tsx` không xóa entry sau khi `signinRedirectCallback` hoàn tất; `safeReturnTo` kiểm tra `/callback` chưa `toLowerCase()`.
- **Design & Functional Requirements:**
  - Giữ tuyệt đối tinh thần **Cobalt v2** trong `design.md`: không thêm viền 1px quanh panel, không dùng gradient/glass/pill, giữ màu nhấn cobalt `< 5%` diện tích.
  - Bổ sung `Skeleton` (dạng dòng, thẻ KPI, bảng, khung biểu đồ), `ErrorBanner` (nền `bg-danger-wash text-danger`, có nút "Thử lại" gọi `refetch`), `CopyButton` (icon `Copy` → `Check` trong 2 giây).
- **Acceptance Criteria:**
  - `safeReturnTo('/Callback?code=1')` trả về `'/'`.
  - `pendingCallbacks` tự dọn key khi promise settle.
  - Mọi màn hình khi `isError` đều hiển thị `ErrorBanner` có nút "Thử lại" hoạt động thật.
  - Mọi màn hình danh sách/dashboard khi `isPending` lần đầu đều hiển thị `Skeleton` giữ nguyên kích thước khối.
- **Tests:** Unit test cho `returnTo.test.ts`, `AuthProvider.test.tsx`, component test cho `ErrorBanner`, `Skeleton`, `CopyButton`.

### 2.2. App Shell & Navigation (`src/components/layout/AppShell.tsx`, `NotificationBell.tsx`)

- **Existing:** Sidebar cố định `16rem` (`.theme-graphite`), thanh top mobile `h-14`, khối tên tenant + gói, danh sách nav lọc theo quyền, cuối sidebar là tên user, Phiên đăng nhập, email, nút Đăng xuất.
- **Missing:**
  1. Chưa có link "Chuyển tới nội dung chính" (`Skip to main content`) cho người dùng bàn phím.
  2. Trên mobile (`< 768px`), bấm mở menu chỉ đổi `aside` từ `hidden` sang `flex` nằm ngay trên `<main>`, đẩy nội dung xuống dưới và không đóng được bằng phím `Escape` hay bấm ra ngoài.
  3. Danh sách 8 mục nav nằm phẳng hoàn toàn, chưa tách nhịp giữa nhóm **Phân tích & Dữ liệu** (`Tổng quan`, `Dữ liệu`, `Phân tích AI`, `Báo cáo`, `Mục tiêu KPI`) và nhóm **Quản trị** (`Thành viên`, `Vai trò`, `Nhật ký`).
  4. `NotificationBell` chỉ gọi `GET /notifications?unread=true`, nên khi bấm "Đánh dấu đã đọc hết" danh sách trống trơn, không xem lại được thông báo vừa đọc.
- **Design & Functional Requirements:**
  - Tuân thủ `design.md`: Sidebar không dùng nhãn chữ in hoa giãn chữ; thay vào đó dùng khoảng cách nhịp (`mt-4 pt-4`) giữa nhóm nghiệp vụ và nhóm quản trị.
  - Trên mobile, khi `menuOpen = true`, sidebar hiển thị dạng lớp phủ (overlay `bg-scrim` + drawer bên trái), khóa cuộn `body`, bấm `Escape` hoặc bấm backdrop thì đóng và trả focus về nút menu.
  - `NotificationBell` có tab/chế độ chuyển "Chưa đọc" / "Tất cả" (gọi `GET /notifications?unread=false` khi xem Tất cả) để người dùng xem lại được 50 thông báo gần nhất.
  - Khối tài khoản ở đáy sidebar hiển thị ô chữ viết tắt (`initialsOf(me.fullName)`) đồng bộ với `ProfilePage`.
- **Acceptance Criteria:**
  - Nhấn `Tab` lần đầu tiên trên bất kỳ trang nào hiện nút "Chuyển tới nội dung chính"; nhấn `Enter` chuyển focus tới `<main>`.
  - Ở viewport `390×844`, mở menu không đẩy `<main>` xuống dưới; nhấn `Escape` đóng menu.
  - Trong `NotificationBell`, chuyển sang "Tất cả" gọi `/notifications?unread=false` và hiển thị cả thông báo đã đọc (phân biệt thông báo chưa đọc bằng chấm tròn cobalt `bg-accent`).
- **Tests:** Mở rộng `AppShell.test.tsx` và `NotificationBell.test.tsx`.

### 2.3. Tổng quan — Dashboard (`src/features/dashboard`)

- **Existing:** Bộ lọc `dataset`, `from`, `to`, `region` lưu trên URL; 7 thẻ KPI (thẻ Doanh thu dẫn đầu nền `bg-ink text-paper-2 sm:col-span-2`); 5 biểu đồ Recharts (Line theo tháng, Bar danh mục, Bar khu vực, Donut kênh, Bar ngang Top 10 sản phẩm) kèm `<details>Xem bảng số liệu</details>`.
- **Missing:**
  1. Bộ lọc chưa nằm trong thanh công cụ (`Panel` gọn), chưa có nút chọn nhanh kỳ (30 ngày cuối, Quý cuối, Năm cuối, Toàn bộ kỳ dữ liệu của dataset) và nút "Đặt lại".
  2. Biểu đồ xu hướng chưa cho phép chuyển giữa **Theo tháng (`month`)** và **Theo ngày (`day`)** (khi khoảng ngày ≤ 366 ngày, backend `GetTimeseriesQuery` hỗ trợ `granularity=day`).
  3. Các biểu đồ chưa khai thác 2 chỉ số còn lại trong `MetricRowDto` (`grossProfit`, `orders`): người dùng không thể chuyển xem biểu đồ theo **Doanh thu / Lợi nhuận gộp / Số đơn**.
  4. Chưa có biểu đồ/bảng **Phân khúc khách hàng (`customer_segment`)** dù backend `GetBreakdownQuery` đã hỗ trợ sẵn.
  5. Chưa hiển thị tiến độ so với **Mục tiêu KPI tháng** (nếu kỳ đang xem nằm trong một tháng hoặc có mục tiêu của tháng cuối).
  6. Thẻ KPI chưa có chú thích công thức (ví dụ: Biên lợi nhuận gộp = Lợi nhuận gộp / Doanh thu) và khi đang tải lại dữ liệu chưa có trạng thái làm mờ nhẹ (`isFetching`).
- **Design & Functional Requirements:**
  - Đặt bộ lọc trong một khối công cụ `bg-paper-2 rounded-panel px-5 py-4` có hiển thị khoảng ngày khả dụng của dataset (`minDate` – `maxDate`), các nút preset kỳ nhanh, và nút "Đặt lại" khi đang lọc khác mặc định.
  - Thêm bộ chọn chỉ số hiển thị cho biểu đồ (`Doanh thu` · `Lợi nhuận gộp` · `Số đơn`) và nút chuyển `Theo tháng` / `Theo ngày` trên biểu đồ xu hướng (tự động disable `Theo ngày` kèm `title` giải thích khi khoảng ngày > 366 ngày, đúng luật `MaxDailyRangeDays = 366` của backend).
  - Thêm biểu đồ `Doanh thu theo phân khúc khách hàng` (`dimension=customer_segment`), bố cục lưới 2 cột cân đối (1 biểu đồ xu hướng toàn chiều ngang + 4 biểu đồ breakdown 2×2 + 1 biểu đồ Top 10 sản phẩm toàn chiều ngang).
  - Thay `<Spinner />` rời rạc bằng `DashboardSkeleton` và lỗi bằng `ErrorBanner` có nút "Thử lại".
- **Acceptance Criteria:**
  - Chọn `Theo ngày` khi khoảng ngày ≤ 366 ngày gửi `granularity=day` lên `/metrics/timeseries`; khi khoảng ngày > 366 ngày nút `Theo ngày` bị khóa và giải thích "Xem theo ngày tối đa 1 năm".
  - Đổi chỉ số sang `Lợi nhuận gộp` cập nhật toàn bộ biểu đồ và tooltip sang `grossProfit`.
  - Biểu đồ Phân khúc khách hàng gọi `/metrics/breakdown?dimension=customer_segment`.
  - Ở 1440px, 768px, 390px không có tràn ngang, nhãn trục không đè lên nhau.
- **Tests:** Mở rộng `DashboardPage.test.tsx` kiểm tra chuyển `granularity`, đổi metric, preset kỳ, `customer_segment` và nút "Thử lại" khi lỗi.

### 2.4. Dữ liệu — Datasets & Import Workflow (`src/features/datasets`)

- **Existing:** Danh sách dataset (`DatasetsPage`), tạo dataset (`CreateDatasetDialog`), chi tiết dataset (`DatasetDetailPage`) với thẻ nhắc version dở dang, `UploadDropzone`, `PreviewTable` 100 dòng, `VersionHistory`, xóa dataset; trang theo dõi version (`ImportVersionPage`) với `MappingForm` và `ErrorReport`.
- **Missing:**
  1. `DatasetsPage`: `PageHeader` chưa có `stats` (Tổng số dataset); bảng chưa có badge trạng thái ("Sẵn sàng" / "Chưa có dữ liệu") và cột thao tác.
  2. `DatasetDetailPage`:
     - `PageHeader` chưa hiển thị dải `stats` (Số dòng hiện hành, Số cột đã ghép, Lần tải lên gần nhất).
     - Chưa hiển thị cấu hình ghép cột (`dataset.schema`) đang lưu của dataset và chưa cho phép chỉnh sửa qua `PUT /datasets/{id}/schema`.
     - `PreviewTable` 100 dòng chưa có thanh tìm kiếm nhanh trên client, đếm số dòng/cột đang hiển thị, và khung cuộn dọc `max-h-[32rem]` với sticky header.
  3. `ImportVersionPage`:
     - Chưa có Stepper 4 bước (1. Tải file → 2. Phân tích cột → 3. Ghép cột → 4. Nhập dữ liệu) để định vị trạng thái `Pending` / `Analyzing` / `AwaitingMapping` / `Importing` / `Ready` / `Failed`.
     - Khi `Ready`, ngoài link "Xem dữ liệu" nên có nút mở nhanh "Xem Tổng quan" (`/dashboard?dataset=${id}`) và "Hỏi AI trên dữ liệu này" (`/analysis?dataset=${id}`).
     - `ErrorReport`: Khi có nhiều dòng lỗi, cần bộ lọc theo tên cột bị lỗi và khung cuộn có sticky header.
- **Acceptance Criteria:**
  - `DatasetDetailPage` hiển thị dải `stats` thật từ version hiện hành và cho phép xem (và sửa nếu có `dataset.write`) cấu hình schema mặc định qua `PUT /datasets/{id}/schema`.
  - `PreviewTable` có sticky header, giới hạn chiều cao cuộn mượt và ô lọc nhanh dòng xem trước.
  - `ImportVersionPage` hiển thị rõ tiến trình các bước và các nút điều hướng nhanh sau khi `Ready`.
- **Tests:** Mở rộng `DatasetsPage.test.tsx`, `DatasetDetailPage.test.tsx`, `ImportVersionPage.test.tsx`, `PreviewTable.test.tsx`.

### 2.5. Phân tích AI — AI Chat & SSE (`src/features/analysis`)

- **Existing:** Cột trái chọn dataset tạo phiên + danh sách phiên; cột phải `ChatPanel` stream SSE (`step`, `token`, `chart`), render `Markdown`, `AgentChart`, `<details>Xem SQL</details>`, 👍/👎 feedback, nút "Thử lại" khi `Failed`, nút "Huỷ" khi đang stream.
- **Missing:**
  1. **Xóa phiên phân tích:** Backend đã có `DELETE /analysis/sessions/{id}`, nhưng UI chưa có nút xóa phiên kèm `ConfirmDialog`.
  2. **Đặt tiêu đề phiên & thông tin phiên:** Danh sách phiên chỉ hiện `s.title` cắt ngang, chưa hiện thời gian hoạt động (`formatDateTime(s.lastActivityAt)`), chưa cho nhập tiêu đề tùy chọn khi tạo phiên (hoặc tự lấy từ câu hỏi đầu tiên).
  3. **Tự động cuộn (Auto-scroll):** Khi người dùng gửi câu hỏi hoặc khi token/chart đang stream, khung tin nhắn chưa tự cuộn xuống cuối.
  4. **Trạng thái phiên mới (0 tin nhắn):** Khi vừa tạo phiên xong, khung chat trống trơn; cần hiển thị lời chào ngữ cảnh kèm 4 câu hỏi gợi ý mẫu (Prompt Starters, ví dụ: _"Tổng doanh thu và lợi nhuận gộp theo từng tháng?"_, _"Top 5 sản phẩm mang lại lợi nhuận cao nhất?"_, _"So sánh doanh thu giữa các khu vực?"_, _"Kênh bán hàng nào có tỷ lệ chiết khấu cao nhất?"_) để người dùng bấm gửi hoặc điền vào ô hỏi ngay.
  5. **Trải nghiệm ô nhập & SQL:** Chưa hiển thị bộ đếm ký tự (`question.length / 2000`); khối SQL chưa có nút "Sao chép SQL"; bảng Markdown trong câu trả lời chưa được bọc cuộn ngang và kẻ dòng chuẩn.
  6. **Liên kết từ trang khác:** Hỗ trợ query param `/analysis?dataset=<id>` để chọn sẵn dataset trong `NewSessionForm`.
- **Acceptance Criteria:**
  - Bấm nút xóa phiên → `ConfirmDialog` → gọi `DELETE /analysis/sessions/{id}` → xóa khỏi danh sách; nếu đang mở chính phiên đó thì điều hướng về `/analysis`.
  - Khi phiên chưa có tin nhắn nào, hiển thị 4 gợi ý câu hỏi; bấm vào một gợi ý sẽ gửi câu hỏi đó (hoặc điền vào ô nhập).
  - Khung chat tự động cuộn xuống cuối khi có tin nhắn mới hoặc khi đang stream.
  - Khối SQL có nút "Sao chép" chép đúng câu lệnh SQL.
- **Tests:** Mở rộng `AnalysisPage.test.tsx` (test xóa phiên, prompt starters, copy SQL, auto-scroll).

### 2.6. Báo cáo AI (`src/features/reports`)

- **Existing:** Cột trái form tạo báo cáo (`report.export`) + danh sách báo cáo có badge trạng thái; cột phải `ReportDetail` poll 3 giây khi `Pending`, hiển thị 7 thẻ KPI, từng section (`Panel` + `AgentChart`), `Nhận xét của AI` (`Markdown`), nút "Tải PDF" và "Tải Excel".
- **Missing:**
  1. Khi chọn một dataset trong `NewReportForm`, `from` và `to` đang cố định là năm trước (`lastYear-01-01` đến `lastYear-12-31`) bất kể dữ liệu của dataset nằm ở năm nào. Cần tự động khởi tạo `from = dataset.minDate` và `to = dataset.maxDate` khi chọn dataset (giống `DashboardPage`), đồng thời kiểm tra `from <= to` trước khi gửi.
  2. Form tạo báo cáo ở cột trái chưa đặt trong `Panel`, chưa có tiêu đề khối rõ ràng.
  3. Mục trong danh sách báo cáo bên trái chưa hiển thị khu vực (`r.region ?? 'Tất cả khu vực'`) và ngày tạo (`formatDateTime(r.createdAt)`).
  4. Trạng thái `Pending` và `Failed` trong `ReportDetail` còn sơ sài (chỉ 1 dòng `<p>`). Khi `Failed` cần hiện `Panel` cảnh báo kèm gợi ý tạo lại; khi `Pending` cần hiện `Panel` trạng thái tiến trình rõ ràng.
- **Acceptance Criteria:**
  - Chọn dataset trong form báo cáo tự động điền `minDate` và `maxDate` của dataset đó.
  - Nếu `from > to`, chặn gửi ở client và báo lỗi `"Ngày bắt đầu phải trước ngày kết thúc."` (khớp đúng validator của backend).
  - Danh sách báo cáo hiển thị rõ tên dataset, kỳ báo cáo, khu vực, trạng thái và thời gian tạo.
- **Tests:** Mở rộng `ReportsPage.test.tsx`.

### 2.7. Mục tiêu KPI (`src/features/targets`)

- **Existing:** Chọn dataset + tháng (`type="month"`), tải mục tiêu hiện tại của 4 KPI (`revenue`, `gross_profit`, `orders`, `units`), hiển thị hint đọc số rút gọn (`= 24 tỷ`), bấm "Lưu" gửi `PUT` cho ô đổi và `DELETE` cho ô xóa trống.
- **Missing:**
  1. Khi chưa có dataset nào có dữ liệu (`usable.length === 0`), trang chỉ hiện 2 ô Select/Input bị khóa; cần hiển thị `EmptyState` dẫn người dùng tới trang Dữ liệu.
  2. Người dùng đặt mục tiêu tháng nhưng không thấy **số thực tế của tháng đó** ngay trên màn hình để đối chiếu. Có thể gọi `useKpiSummary({ datasetId, from: monthStart, to: monthEnd })` để hiển thị ngay dưới/cạnh mỗi ô mục tiêu: **Thực tế đạt được trong tháng** và **Thanh tiến độ (% hoàn thành mục tiêu)**.
  3. Validation: Khi người dùng nhập số `<= 0` hoặc không phải số hợp lệ, cần hiển thị lỗi tiếng Việt trực tiếp dưới `Field` (`"Mục tiêu phải lớn hơn 0"` — khớp `UpsertKpiTargetValidator`), và nút "Lưu" chỉ bật khi có ít nhất 1 ô thay đổi so với `saved`.
- **Acceptance Criteria:**
  - Hiển thị số thực tế trong tháng và % hoàn thành cạnh mỗi KPI có mục tiêu.
  - Nút "Lưu" bị disable khi chưa có thay đổi (`!isDirty`).
  - Nhập `0` hoặc số âm hiển thị lỗi dưới ô nhập và không gọi API.
- **Tests:** Mở rộng `KpiTargetsPage.test.tsx`.

### 2.8. Quản trị: Thành viên, Vai trò, Nhật ký & Hồ sơ cá nhân (`src/features/users`, `roles`, `audit`, `me`)

- **Existing:**
  - `/admin/users`: Tìm kiếm, phân trang, mời thành viên (`InviteUserDialog`), gán vai trò (`AssignRolesDialog`), khóa/mở khóa (`UserActions`).
  - `/admin/roles`, `/admin/roles/new`, `/admin/roles/:id`: Danh sách vai trò, form tạo/sửa vai trò với nhóm quyền, vai trò hệ thống chỉ đọc.
  - `/admin/audit`: Bảng nhật ký câu hỏi AI + `<details>Xem SQL</details>` + phân trang.
  - `/me/profile`, `/me/sessions`: Xem quyền, đổi tên hiển thị, danh sách phiên + thu hồi phiên.
- **Missing:**
  1. `/admin/users`:
     - `PageHeader` thêm `stats` (Tổng số thành viên).
     - Mỗi dòng thành viên hiển thị avatar chữ viết tắt (`initialsOf`) đồng bộ với `ProfilePage`.
     - `AssignRolesDialog` hiển thị thêm `r.description` và nhãn `Hệ thống` bên dưới tên vai trò để tránh gán nhầm.
  2. `/admin/roles` & `RoleFormPage`:
     - `PageHeader` của `RolesPage` thêm `stats` (Tổng số vai trò, Vai trò tùy chỉnh).
     - Trong `RoleFormPage`, hiển thị bộ đếm số quyền đã chọn (`Đã chọn x/11 quyền`) và nút "Chọn tất cả" / "Bỏ chọn" cho từng nhóm quyền (khi không phải `readOnly`).
  3. `/admin/audit`:
     - Bổ sung bộ lọc `Hoạt động` (`?action=`) lưu trên URL và truyền vào `GET /audit-logs?page=&pageSize=&action=` (backend `ListAuditLogsQuery` đã hỗ trợ sẵn).
     - Bổ sung nút `CopyButton` ("Sao chép SQL") trong khối xem SQL của từng bản ghi nhật ký (và đồng bộ nút này sang `ChatPanel`).
  4. `/me/profile` & `/me/sessions` & `RequirePermission`:
     - `ProfileForm`: Disable nút "Lưu thay đổi" khi họ tên chưa thay đổi so với `me.fullName`.
     - `SessionsPage`: Bỏ class `border border-danger/25` ở thông báo lỗi để đúng quy tắc Cobalt v2; đánh dấu nhãn "Mới nhất" cho phiên đầu tiên trong danh sách.
     - `RequirePermission`: Thêm link "Về trang chủ" (`to="/"`) trong `EmptyState` khi người dùng không có quyền.

---

## 3. Định hướng Tiến hóa Hệ thiết kế Cobalt v2 (Tuân thủ `design.md`)

1. **Giữ nguyên bản sắc Cobalt v2:**
   - Không dùng viền 1px quanh panel/thẻ, không dùng bóng trên vật đứng yên, không dùng gradient/glassmorphism, không dùng chữ mono in hoa giãn chữ.
   - Bề mặt phân tách bằng 3 bậc nền: `bg-paper` (trang) → `bg-paper-2` (panel/bảng/thẻ) → `bg-paper-3` (vùng chìm/hover/badge trung tính/skeleton).
2. **Chuẩn hóa các thành phần còn thiếu trong `design.md` & `src/components/ui`:**
   - **Skeleton:** Nền `bg-paper-3 animate-pulse rounded-control`, kích thước khớp 1:1 với nội dung thật để chống nhảy layout (CLS).
   - **ErrorBanner:** Khối `role="alert"` nền `bg-danger-wash text-danger rounded-panel px-5 py-4 flex items-center justify-between gap-4`, luôn có nút `Button variant="secondary" size="sm"` "Thử lại" khi truyền `onRetry`.
   - **Table & Markdown Table:** Khung `rounded-panel bg-paper-2 overflow-x-auto`, hỗ trợ prop `maxHeight` kèm `sticky top-0 bg-paper-2 z-10` cho `THead` trên các bảng dữ liệu dài.
   - **CopyButton & Filter Toolbar:** Các thanh bộ lọc trên trang `Dashboard`, `Datasets`, `Users`, `Audit` được gom bố cục thống nhất, căn hàng chuẩn xác.
3. **Bảng thuật ngữ Tiếng Việt thống nhất toàn hệ thống:**
   - `Dataset` (danh từ riêng chỉ bộ dữ liệu) / `Dữ liệu` (nhãn bộ chọn và mục điều hướng).
   - `Phiên phân tích` (analysis session) · `Báo cáo` (report) · `Mục tiêu KPI` (KPI targets) · `Thành viên` (user/member) · `Vai trò` (role) · `Quyền` (permission) · `Nhật ký` (audit logs) · `Phiên đăng nhập` (auth session).
   - `Huỷ` → thống nhất viết **`Hủy`** trên toàn bộ giao diện (lưu ý giữ tương thích hoặc cập nhật test nếu test tìm theo chuỗi `"Huỷ"`/`"Đã huỷ."`). _Quyết định: giữ nguyên chuỗi nào đã có test khớp chính xác hoặc cập nhật đồng bộ cả code lẫn test trong cùng commit._

---

## 4. Lộ trình Milestones & Thứ tự Phụ thuộc (Frontend Master Plan)

### Bảng Theo dõi Tiến độ Tổng thể

| ID     | Phase   | Tên Milestone                                                                                             | Phụ thuộc | Số commit dự kiến | Trạng thái  | Commit Hash                     | Ghi chú                                       |
| ------ | ------- | --------------------------------------------------------------------------------------------------------- | --------- | ----------------- | ----------- | ------------------------------- | --------------------------------------------- |
| **A0** | Phase A | Baseline Audit, Master Plan & Prettier/Git Hygiene                                                        | —         | 1                 | Completed   | `eff51d1`                       | Tài liệu hóa audit & master plan              |
| **A1** | Phase A | Auth & Core Hygiene (`returnTo`, `pendingCallbacks`, test types)                                          | A0        | 1                 | Completed   | `0f50ed5`                       | Xử lý 3 tồn đọng kỹ thuật ở `PROGRESS.md`     |
| **B1** | Phase B | Core Feedback & UI Kit (`Skeleton`, `ErrorBanner`, `CopyButton`, `Table` sticky/scroll, `Markdown` table) | A1        | 2                 | Completed   | `4163008`, `7275742`            | Nền tảng cho mọi trang sản phẩm               |
| **A2** | Phase A | AppShell, Mobile Drawer, Skip-Link & NotificationBell History                                             | B1        | 2                 | Completed   | `377325f`, `5e56fa4`            | Nâng cấp khung ứng dụng & chuông thông báo    |
| **C1** | Phase C | Dashboard Pro: Bộ lọc preset, Granularity Ngày/Tháng, Đa chỉ số & Phân khúc KH                            | B1        | 2                 | Completed   | `83c8990`, `545cbdb`, `0023120` | Khai thác tối đa API Analytics sẵn có         |
| **C2** | Phase C | Datasets & Import Experience: Stats, Schema Viewer/Editor, Preview Filter & Stepper                       | B1        | 2                 | Completed   | `75f6c3a`, `276478d`            | Hoàn thiện luồng dữ liệu đầu vào              |
| **C3** | Phase C | AI Analysis Workspace: Xóa phiên, Prompt Starters, Auto-scroll, Copy SQL & Bộ đếm ký tự                   | B1        | 2                 | Completed   | `8e2ab5b`, `1fb83a1`            | Hoàn thiện trải nghiệm hỏi đáp AI             |
| **C4** | Phase C | Reports & KPI Targets: Đồng bộ khoảng ngày dataset, So sánh Thực tế vs Mục tiêu & Tiến độ                 | B1, C1    | 2                 | Completed   | `5a8cf32`, `363f844`            | Kết nối mục tiêu KPI với số liệu thực tế      |
| **C5** | Phase C | Admin & Account Polish: Users, Roles, Audit Filter (`?action=`), Profile, Sessions & 403/404              | B1        | 2                 | Completed   | `f7db3a3`, `f704682`            | Hoàn thiện khu vực quản trị & tài khoản       |
| **D1** | Phase D | UX, Responsive, Keyboard A11y & Edge Cases Polish toàn hệ thống                                           | C1–C5     | 1                 | Completed   | _(commit)_                      | Rà soát tương tác, bàn phím & edge cases      |
| **E1** | Phase E | Visual QA Cross-Viewport (1440/768/390 × Light/Dark), E2E Expansion & Final Audit                         | D1        | 1–2               | In Progress | —                               | Kiểm chứng hình ảnh, E2E & báo cáo nghiệm thu |

---

### Chi tiết Từng Milestone

#### Milestone A0 — Baseline Audit, Master Plan & Git Hygiene

- **Mục tiêu:** Lưu trữ toàn bộ kết quả khảo sát, bảng đối chiếu API và lộ trình thực thi vào `frontend/MASTER-PLAN.md`; đảm bảo nhánh làm việc đúng yêu cầu.
- **Phạm vi:** `frontend/MASTER-PLAN.md`, `.gitattributes` (nếu cần cố định LF cho frontend) hoặc quy ước Prettier.
- **Acceptance Criteria:**
  - `frontend/MASTER-PLAN.md` đầy đủ, rõ ràng, phản ánh đúng 100% trạng thái repo.
  - Không đụng chạm tới `backend/global.json`.
- **Commit dự kiến:** `docs(frontend): add comprehensive frontend audit and master plan`

#### Milestone A1 — Auth & Core Technical Debt Cleanup

- **Mục tiêu:** Giải quyết dứt điểm 3 vấn đề kỹ thuật đã được ghi nhận tại mục "Vấn đề đã biết" của `frontend/PROGRESS.md` (dòng 95–99).
- **Phạm vi:** `src/auth/returnTo.ts`, `src/auth/returnTo.test.ts`, `src/auth/AuthProvider.tsx`, `src/auth/AuthProvider.test.tsx`, `src/api/client.test.ts`.
- **Chi tiết triển khai:**
  1. Trong `safeReturnTo`: kiểm tra đường dẫn `/callback` không phân biệt hoa thường (`value.toLowerCase()`).
  2. Trong `AuthProvider.tsx`: xóa entry trong `pendingCallbacks` sau khi promise settle (hoặc giữ kết quả ngắn hạn đủ cho StrictMode double-mount rồi dọn qua `queueMicrotask` / `setTimeout(..., 0)` để không rò rỉ đối tượng `User` trong bộ nhớ lâu dài).
  3. Trong `src/api/client.test.ts`: bỏ `/// <reference types="node" />` nếu `tsconfig` đã hỗ trợ hoặc cô lập kiểu để không lọt sang code app.
- **Acceptance Criteria:**
  - `safeReturnTo('/Callback')` và `safeReturnTo('/CALLBACK?code=abc')` đều trả về `'/'`.
  - `pendingCallbacks` không giữ vĩnh viễn đối tượng `User` sau khi `completeSignin` hoàn tất.
  - `npm run typecheck`, `npm run lint`, `npm run test` pass 100%.
- **Commit dự kiến:** `fix(auth): clean up pending callback cache and case-insensitive returnTo check`

#### Milestone B1 — Core Feedback & UI Kit Upgrade (`Skeleton`, `ErrorBanner`, `CopyButton`, `Table`, `Markdown`)

- **Mục tiêu:** Cung cấp bộ component phản hồi và hiển thị dữ liệu chuẩn enterprise theo đúng hệ thiết kế Cobalt v2.
- **Phạm vi:**
  - Tạo mới: `src/components/ui/Skeleton.tsx`, `src/components/ui/ErrorBanner.tsx`, `src/components/ui/CopyButton.tsx` (+ file test).
  - Nâng cấp: `src/components/ui/Table.tsx` (hỗ trợ prop `maxHeight` + `stickyHeader`), `src/components/ui/Markdown.tsx` (bọc `table` trong khung cuộn ngang và kẻ dòng `border-rule`), `design.md` (cập nhật quy ước `Skeleton`, `ErrorBanner`, `CopyButton`).
- **Acceptance Criteria:**
  - `ErrorBanner` hiển thị thông báo lỗi với `role="alert"`, nền `bg-danger-wash text-danger`, và nút "Thử lại" khi có `onRetry`.
  - `CopyButton` sao chép nội dung vào clipboard, đổi nhãn/icon sang "Đã chép" trong 2 giây và hỗ trợ bàn phím.
  - `Table` với `stickyHeader` giữ cố định `thead` khi cuộn trong khung `maxHeight`.
  - `Markdown` render bảng Markdown có đường kẻ dòng, căn lề rõ ràng và không gây tràn ngang trang trên mobile.
- **Commits dự kiến:**
  1. `feat(ui): add Skeleton, ErrorBanner and CopyButton components`
  2. `feat(ui): support sticky table headers and scrollable markdown tables`

#### Milestone A2 — AppShell, Mobile Drawer, Skip-Link & NotificationBell History

- **Mục tiêu:** Hoàn thiện khung ứng dụng (`AppShell`) và chuông thông báo (`NotificationBell`) đạt chuẩn SaaS thực tế trên cả Desktop lẫn Mobile.
- **Phạm vi:** `src/components/layout/AppShell.tsx`, `src/components/layout/AppShell.test.tsx`, `src/components/layout/nav.ts`, `src/features/notifications/NotificationBell.tsx`, `src/features/notifications/NotificationBell.test.tsx`, `src/features/notifications/api.ts`.
- **Chi tiết triển khai:**
  1. Thêm link "Chuyển tới nội dung chính" (`sr-only focus:not-sr-only`) nhảy tới `#main-content`.
  2. На mobile (`< md`), khi mở menu: hiển thị lớp phủ `bg-scrim` + sidebar trượt dạng overlay cố định, đóng khi nhấn `Escape` hoặc bấm vào lớp phủ.
  3. Chia mục nav trong sidebar thành 2 nhóm có nhịp khoảng cách tinh tế (Nghiệp vụ vs Quản trị) và bổ sung avatar viết tắt (`initialsOf`) ở mục hồ sơ cuối sidebar.
  4. Trong `NotificationBell`: thêm bộ chuyển xem `Chưa đọc` / `Gần đây` (gọi `GET /notifications?unread=false` khi chọn `Gần đây`), hiển thị chấm cobalt cho thông báo chưa đọc (`!n.readAt`).
- **Acceptance Criteria:**
  - Nhấn `Escape` đóng được menu mobile.
  - Skip-link hoạt động khi nhấn `Tab` đầu tiên.
  - `NotificationBell` chuyển đổi được giữa danh sách chưa đọc và 50 thông báo gần nhất.
- **Commits dự kiến:**
  1. `feat(layout): improve AppShell with skip link, mobile overlay drawer and grouped nav`
  2. `feat(notifications): add recent notifications view alongside unread filter`

#### Milestone C1 — Dashboard Pro: Bộ lọc Preset, Granularity Ngày/Tháng, Đa chỉ số & Phân khúc KH

- **Mục tiêu:** Đưa trang Tổng quan (`/dashboard`) lên chuẩn bảng điều khiển tài chính cao cấp, khai thác toàn bộ khả năng của backend Analytics API.
- **Phạm vi:** `src/features/dashboard/DashboardPage.tsx`, `src/features/dashboard/DashboardCharts.tsx`, `src/features/dashboard/KpiCards.tsx`, `src/features/dashboard/kpiCatalog.ts`, `src/features/dashboard/api.ts`, `src/features/dashboard/types.ts`, `src/features/dashboard/DashboardPage.test.tsx`.
- **Chi tiết triển khai:**
  1. Gom thanh bộ lọc vào khối điều khiển tinh gọn, bổ sung các nút chọn nhanh kỳ (30 ngày cuối, 90 ngày cuối, Năm cuối của dữ liệu, Toàn kỳ) dựa trên `dataset.minDate` và `dataset.maxDate`, cùng nút "Đặt lại" khi đang lọc.
  2. Cho phép chọn `Theo tháng` / `Theo ngày` trên biểu đồ xu hướng (`GET /metrics/timeseries?granularity=day|month`), tự khóa `Theo ngày` khi khoảng ngày > 366 ngày.
  3. Cho phép chuyển chỉ số biểu đồ giữa **Doanh thu**, **Lợi nhuận gộp**, **Số đơn** (dữ liệu đã có sẵn trong `MetricRow`).
  4. Bổ sung biểu đồ **Phân khúc khách hàng** (`dimension=customer_segment`).
  5. Bổ sung chú thích công thức (`description`) cho 7 thẻ KPI trong `KPI_CATALOG` (hiển thị qua tooltip/`title` và dòng phụ tinh tế).
  6. Sử dụng `Skeleton` khi đang tải và `ErrorBanner` có nút "Thử lại" khi API lỗi.
- **Acceptance Criteria:**
  - Chuyển đổi mượt mà giữa `Theo tháng` và `Theo ngày` (khi kỳ ≤ 366 ngày).
  - Chuyển đổi được chỉ số biểu đồ giữa Doanh thu, Lợi nhuận gộp và Số đơn.
  - Hiển thị biểu đồ Phân khúc khách hàng từ `/metrics/breakdown?dimension=customer_segment`.
  - Lỗi tải danh sách dataset hoặc KPI hiển thị `ErrorBanner` có nút "Thử lại".
- **Commits dự kiến:**
  1. `feat(dashboard): add period presets, KPI descriptions, skeleton and retry states`
  2. `feat(dashboard): support daily granularity, metric switcher and customer segment chart`

#### Milestone C2 — Datasets & Import Experience: Stats, Schema Viewer/Editor, Preview Filter & Stepper

- **Mục tiêu:** Nâng cấp toàn diện luồng quản lý và nhập dữ liệu (`/datasets`, `/datasets/:id`, `/datasets/:id/versions/:versionId`).
- **Phạm vi:** `src/features/datasets/DatasetsPage.tsx`, `src/features/datasets/DatasetDetailPage.tsx`, `src/features/datasets/PreviewTable.tsx`, `src/features/datasets/ImportVersionPage.tsx`, `src/features/datasets/ErrorReport.tsx`, `src/features/datasets/api.ts`, và các file test tương ứng.
- **Chi tiết triển khai:**
  1. `DatasetsPage`: thêm `stats` trên `PageHeader`, badge trạng thái dataset ("Sẵn sàng" / "Chưa nhập"), skeleton bảng và `ErrorBanner`.
  2. `DatasetDetailPage`:
     - Hiển thị `stats` trên `PageHeader` (Số dòng hiện hành, Khoảng thời gian, Lần tải lên gần nhất).
     - Hiển thị khối "Cấu hình ghép cột đã lưu" khi `dataset.schema` có dữ liệu.
     - `PreviewTable`: thêm ô lọc nhanh dòng xem trước, hiển thị tổng số dòng/cột đang xem, bọc trong `Table` có `stickyHeader` và `maxHeight`.
  3. `ImportVersionPage`:
     - Thêm thanh tiến trình 4 bước (Tải file → Phân tích cột → Ghép cột → Nhập dữ liệu).
     - Khi `Ready`, thêm nút dẫn sang "Xem Tổng quan" (`/dashboard?dataset=${id}`) và "Phân tích AI" (`/analysis?dataset=${id}`).
     - Trong `ErrorReport`: thêm bộ lọc theo cột lỗi và sticky header cho bảng lỗi.
- **Acceptance Criteria:**
  - Trang chi tiết dataset hiển thị đầy đủ chỉ số và bảng preview có sticky header + lọc nhanh.
  - Trang version hiển thị rõ bước hiện tại trong quy trình 4 bước và có CTA liên thông sang Dashboard/AI khi nhập xong.
- **Commits dự kiến:**
  1. `feat(datasets): enrich dataset list and detail page with stats, schema summary and sticky preview`
  2. `feat(datasets): add import progress stepper, error column filter and post-import CTAs`

#### Milestone C3 — AI Analysis Workspace: Xóa phiên, Prompt Starters, Auto-scroll, Copy SQL & Bộ đếm ký tự

- **Mục tiêu:** Hoàn thiện không gian làm việc Phân tích AI (`/analysis/:sessionId?`) thành một trợ lý phân tích dữ liệu thực thụ.
- **Phạm vi:** `src/features/analysis/AnalysisPage.tsx`, `src/features/analysis/ChatPanel.tsx`, `src/features/analysis/api.ts`, `src/features/analysis/AnalysisPage.test.tsx`.
- **Chi tiết triển khai:**
  1. Thêm hook `useDeleteSession` gọi `DELETE /analysis/sessions/{id}`; thêm nút xóa phiên (kèm `ConfirmDialog`) trên từng phiên trong danh sách hoặc đầu khung chat.
  2. Hỗ trợ nhận `?dataset=<id>` trên URL để tự chọn dataset khi chuyển từ trang Dataset sang.
  3. Hiển thị thời gian hoạt động (`formatDateTime(s.lastActivityAt)`) dưới tiêu đề mỗi phiên.
  4. Khi phiên đang mở chưa có tin nhắn nào (`list.length === 0 && !chat.live`), hiển thị 4 thẻ gợi ý câu hỏi mẫu (Prompt Starters) để người dùng bấm gửi ngay.
  5. Tự động cuộn khung tin nhắn xuống cuối khi danh sách tin nhắn thay đổi hoặc khi `chat.live` cập nhật.
  6. Thêm bộ đếm ký tự `${question.length}/${MAX_QUESTION}` dưới ô nhập và nút `CopyButton` cho từng câu lệnh SQL trong `<details>Xem SQL</details>`.
- **Acceptance Criteria:**
  - Xóa được phiên chat qua `DELETE /analysis/sessions/{id}` sau khi xác nhận; nếu xóa phiên đang mở thì quay về `/analysis`.
  - Phiên mới hiển thị 4 gợi ý câu hỏi; bấm vào gợi ý gửi câu hỏi ngay.
  - Tự cuộn xuống cuối khi gửi/stream; sao chép được SQL.
- **Commits dự kiến:**
  1. `feat(analysis): support session deletion, last activity timestamp and dataset URL preselection`
  2. `feat(analysis): add prompt starters, auto-scroll, SQL copy button and character counter`

#### Milestone C4 — Reports & KPI Targets: Đồng bộ khoảng ngày Dataset, So sánh Thực tế vs Mục tiêu & Tiến độ

- **Mục tiêu:** Khắc phục điểm đứt gãy UX giữa Dữ liệu, Báo cáo (`/reports`) và Mục tiêu KPI (`/kpi-targets`).
- **Phạm vi:** `src/features/reports/ReportsPage.tsx`, `src/features/reports/ReportDetail.tsx`, `src/features/reports/ReportsPage.test.tsx`, `src/features/targets/KpiTargetsPage.tsx`, `src/features/targets/KpiTargetsPage.test.tsx`.
- **Chi tiết triển khai:**
  1. `ReportsPage`:
     - Bọc `NewReportForm` trong `Panel title="Tạo báo cáo mới"`.
     - Khi dataset mặc định hoặc dataset người dùng chọn có `minDate` và `maxDate`, tự động cập nhật `from` và `to` theo khoảng ngày của dataset đó (nếu người dùng chưa tự sửa tay), tránh lỗi tạo báo cáo cho năm không có dữ liệu.
     - Kiểm tra `from <= to` trước khi gửi.
     - Danh sách báo cáo hiển thị thêm khu vực (`r.region ?? 'Tất cả khu vực'`) và thời điểm tạo.
     - `ReportDetail`: Nâng cấp giao diện trạng thái `Pending` và `Failed` trong `Panel`.
  2. `KpiTargetsPage`:
     - Nếu chưa có dataset nào có dữ liệu (`usable.length === 0`), hiển thị `EmptyState` dẫn sang `/datasets`.
     - Gọi `useKpiSummary` cho tháng đang chọn (`from = YYYY-MM-01`, `to = ngày cuối tháng`) để hiển thị **Thực tế trong tháng** và **Thanh tiến độ (% đạt mục tiêu)** ngay dưới mỗi ô mục tiêu.
     - Kiểm tra số nhập phải `> 0`, báo lỗi rõ ở `Field`, và disable nút "Lưu" khi chưa có thay đổi.
- **Acceptance Criteria:**
  - Form báo cáo tự lấy khoảng ngày của dataset và chặn khi `from > to`.
  - Trang Mục tiêu KPI hiển thị số thực tế trong tháng và % hoàn thành mục tiêu, khóa nút "Lưu" khi chưa sửa.
- **Commits dự kiến:**
  1. `feat(reports): sync report date range with selected dataset and refine report statuses`
  2. `feat(targets): display actual monthly KPI progress alongside targets and validate inputs`

#### Milestone C5 — Admin & Account Polish: Users, Roles, Audit Filter (`?action=`), Profile, Sessions & 403/404

- **Mục tiêu:** Hoàn thiện đồng bộ khu vực Quản trị (`/admin/users`, `/admin/roles`, `/admin/audit`), Hồ sơ (`/me/profile`, `/me/sessions`) và trang lỗi hệ thống.
- **Phạm vi:** `src/features/users/*`, `src/features/roles/*`, `src/features/audit/*`, `src/features/me/*`.
- **Chi tiết triển khai:**
  1. `UsersPage` & `AssignRolesDialog`: Thêm `stats` tổng thành viên trên `PageHeader`; thêm avatar viết tắt (`initialsOf`) cho từng dòng; hiển thị mô tả vai trò và badge "Hệ thống" trong `AssignRolesDialog`.
  2. `RolesPage` & `RoleFormPage`: Thêm `stats` trên `RolesPage`; trong `RoleFormPage` hiển thị số quyền đang chọn (`x/11 quyền`) và nút "Chọn tất cả" / "Bỏ chọn" cho từng nhóm quyền khi tạo/sửa vai trò tùy chỉnh.
  3. `AuditLogsPage`: Thêm bộ lọc `Hoạt động` (`?action=` lưu trên URL, truyền lên `GET /audit-logs?page=&pageSize=&action=`); thêm `CopyButton` cho khối SQL; dùng `ErrorBanner` và `Skeleton`.
  4. `ProfilePage`, `SessionsPage`, `RequirePermission`:
     - `ProfileForm`: chỉ bật nút "Lưu thay đổi" khi `form.formState.isDirty`.
     - `SessionsPage`: bỏ `border` thừa ở khối lỗi để chuẩn Cobalt v2; gắn badge "Mới nhất" cho phiên đầu tiên.
     - `RequirePermission`: thêm link "Về trang chủ" trong `EmptyState` 403.
- **Acceptance Criteria:**
  - Lọc hoạt động trên `/admin/audit` gửi đúng query `?action=` lên API và lưu trên URL.
  - `RoleFormPage` có nút chọn/bỏ chọn nhanh theo nhóm và đếm số quyền đã chọn.
  - `AssignRolesDialog` hiển thị mô tả của từng vai trò.
  - `RequirePermission` có nút quay về trang chủ.
- **Commits dự kiến:**
  1. `feat(admin): enhance users and roles management with role descriptions and group selection`
  2. `feat(audit,me): add audit action filter, SQL copy button and profile/session polish`

#### Milestone D1 — UX, Responsive, Keyboard A11y & Edge Cases Polish

- **Mục tiêu:** Rà soát xuyên suốt mọi màn hình để đảm bảo tính thống nhất của tương tác, copywriting tiếng Việt, khả năng điều hướng bàn phím, `prefers-reduced-motion` và xử lý edge-case.
- **Phạm vi:** Rà soát toàn bộ `src/features/*` và `src/components/*`.
- **Acceptance Criteria:**
  - Không còn màn hình nào dùng `<p class="text-danger">` trần không có nút "Thử lại" cho lỗi tải dữ liệu chính.
  - Không có cuộn ngang cấp trang ở 390px, 768px, 1440px.
  - Toàn bộ quality gates (`typecheck`, `lint`, `test`, `build`) pass 100%, bundle entry gzip < 250 kB.
- **Commit dự kiến:** `refactor(frontend): unify error recovery, responsive layouts and keyboard accessibility`

#### Milestone E1 — Visual QA Cross-Viewport, E2E Expansion & Final Audit

- **Mục tiêu:** Kiểm chứng thực tế bằng trình duyệt / Playwright trên 3 viewport × 2 theme, mở rộng bộ kiểm thử và lập báo cáo nghiệm thu cuối cùng (Final Frontend Report).
- **Phạm vi:** `e2e/`, `frontend/MASTER-PLAN.md`, `frontend/PROGRESS.md`.
- **Acceptance Criteria:**
  - Chụp và phân tích screenshot ở 1440×900, 768×1024, 390×844 cho cả Light và Dark theme.
  - Mọi lỗi thị giác phát hiện từ ảnh chụp đều đã được sửa.
  - Hoàn tất báo cáo Final Audit đầy đủ bằng chứng.
- **Commit dự kiến:** `test(e2e): add cross-viewport visual QA spec and complete final frontend audit`

---

## 5. Chiến lược Kiểm thử (Testing Strategy) & Git Commit Strategy

### 5.1. Chiến lược Kiểm thử Nhiều Tầng

1. **Unit Tests (`*.test.ts`):** Kiểm tra các hàm thuần túy (`format.ts`, `kpiChange.ts`, `mapping.ts`, `upload.ts`, `returnTo.ts`, `tokenSession.ts`, `errors.ts`).
2. **Component & Integration Tests (`*.test.tsx` với Vitest + Testing Library + MSW):**
   - Mỗi trang và tính năng mới đều phải có test kiểm tra: trạng thái đang tải, trạng thái có dữ liệu, trạng thái rỗng, trạng thái lỗi (kèm nút "Thử lại"), phân quyền (`adminMe`, `analystMe`, `viewerMe`) và tương tác form/dialog.
   - Tuân thủ tuyệt đối quyết định **F14 & F22**: dùng `File` của `node:buffer` hoặc mock `uploadDatasetFile` khi test upload trong jsdom.
   - Chạy toàn bộ `npm run test` sau mỗi thay đổi để đảm bảo 0 regression trên 197+ tests hiện có.
3. **E2E & Accessibility Tests (`e2e/*.spec.ts` với Playwright + `@axe-core/playwright`):**
   - Chạy trên bản build thật + `vite preview` (cổng 5173, bật đầy đủ header CSP) để kiểm chứng cả luồng PKCE, import CSV, xem Dashboard, quét axe WCAG 2 A/AA và kiểm tra 0 vi phạm CSP.
4. **Visual QA (1440px / 768px / 390px × Light / Dark):**
   - Chụp ảnh render thực tế qua Playwright / Browser Subagent, lưu vào `frontend/test-results/visual/` (đã nằm trong `.gitignore`), đọc trực tiếp từng file ảnh bằng công cụ `read_file` để kiểm tra 15 tiêu chí thị giác của Quality Gate G1.

### 5.2. Quy tắc Git & Commit Hygiene

- **Định dạng commit message:** `<type>(<scope>): <mô tả ngắn gọn bằng tiếng Anh ở thể mệnh lệnh>` (khớp 100% với lịch sử Git hiện tại của repo: `feat(frontend): ...`, `perf(frontend): ...`, `test(frontend): ...`).
- **Quy tắc bất khả xâm phạm:**
  1. Chỉ stage các file thuộc milestone hiện tại bằng `git add <file1> <file2>`. Không bao giờ dùng `git add -A` hoặc `git add .`.
  2. Tuyệt đối không stage hoặc commit `backend/global.json` hay bất kỳ file nào ngoài `frontend/`.
  3. Trước mỗi commit, chạy `npx prettier --write <các file đã sửa>` để code sạch đẹp, nhưng không format tràn lan các file không liên quan.
  4. Mỗi commit đều phải vượt qua `npm run typecheck`, `npm run lint`, `npm run test` và `npm run build`.
  5. Không push, không merge, không rebase hay force push.

---

## 6. Quyết định Kiến trúc & Thiết kế Bổ sung (Nối tiếp F1–F23 trong `PROGRESS.md`)

| #       | Quyết định                                                                                                                                                                                                                                                       | Lý do                                                                                                                                                            |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F24** | Nâng cấp hệ thiết kế lên **Cobalt v3** (`design.md`, `tokens.css`): bổ sung viền kiến trúc mảnh `1px border-rule/80`, độ nổi `shadow-lift`, phân tách header `Panel`, cùng hệ `Skeleton`, `ErrorBanner`, `CopyButton`, `Table` sticky header                     | Giải quyết triệt để cảm giác phẳng, thiếu chiều sâu của Cobalt v2 trên màn hình lớn mà vẫn giữ bản sắc bảng đồng hồ tài chính Cobalt                             |
| **F25** | Khai thác toàn bộ các tính năng Backend đã xây dựng sẵn (`DELETE /analysis/sessions/{id}`, `granularity=day`, `dimension=customer_segment`, `MetricRow.grossProfit/orders`, `GET /audit-logs?action=`, `GET /notifications?unread=false`) & bo góc `4px/6px/8px` | Mang lại giá trị sản phẩm thật 100% với dữ liệu thật từ server mà không cần sửa một dòng code nào ở `backend/`                                                   |
| **F26** | Thiết kế lại 7 thẻ KPI (Hero Cobalt cho Doanh thu tương thích Dark/Light mode, icon ngữ nghĩa, pill biến động), biểu đồ vùng `AreaChart` và Ma trận 4 thẻ Mục tiêu KPI (`/kpi-targets`) có đối chiếu thực tế tháng                                               | Khắc phục thẻ Doanh thu đảo màu trắng chói trên Dark Mode và biến trang Mục tiêu KPI từ 4 ô input đơn điệu thành bảng điều khiển quản trị định mức chuyên nghiệp |
| **F27** | Bộ phân tích bảng GFM gốc (`splitGfmTables`) trong `src/components/ui/Markdown.tsx`                                                                                                                                                                              | Khắc phục lỗi `react-markdown` v10 không tự parse bảng GFM dạng ống (`\| Cột \| Cột \|`) trong câu trả lời của AI Agent                                          |
| **F28** | Thiết kế Cổng xác thực OAuth 2.0 PKCE (`FullPageSpinner`, `FullPageMessage` với thanh tiến trình 3 bước) và `EmptyState` có huy hiệu biểu tượng ngữ nghĩa                                                                                                        | Nâng tầm toàn bộ trải nghiệm trước đăng nhập, trong lúc chuyển hướng/callback OAuth 2.0 PKCE, khi mất kết nối máy chủ Identity và khi trang chưa có dữ liệu      |

---

## 8. Bảng Tổng kết Thực thi Milestones (A0 → E1 & Visual Transformation UV1 → UV6)

| Milestone        | Trạng thái | Tóm tắt kết quả đã hoàn thành & kiểm chứng                                                                                                                                                                                                                                                                                                         |
| ---------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A0**           | ✅ DONE    | Dọn cache `pendingCallbacks`, sửa `safeReturnTo('/Callback')` không phân biệt hoa thường, tách `tsconfig.app.json` & `tsconfig.test.json`.                                                                                                                                                                                                         |
| **A1**           | ✅ DONE    | Xây dựng `Skeleton`, `ErrorBanner`, `CopyButton`, nâng cấp `Table` sticky header & `tabIndex={0}` đạt chuẩn axe WCAG 2 A/AA.                                                                                                                                                                                                                       |
| **B1**           | ✅ DONE    | Nâng cấp `AppShell` (skip-to-content link, mobile drawer đóng bằng `Esc`, chia nhóm điều hướng, thẻ tổ chức) & `NotificationBell` (Chưa đọc / Gần đây).                                                                                                                                                                                            |
| **C1**           | ✅ DONE    | Nâng cấp `/dashboard` (preset kỳ, 7 thẻ KPI Cobalt v3 có icon & pill biến động, `AreaChart` có dải tổng/đỉnh, chuyển metric & xem theo ngày/phân khúc).                                                                                                                                                                                            |
| **C2**           | ✅ DONE    | Nâng cấp `/datasets`, `/datasets/:id`, `/datasets/:id/versions/:versionId` (dải chỉ số `PageHeader`, dropzone viền nét đứt, import stepper 4 bước, lọc cột lỗi, CTA hậu import).                                                                                                                                                                   |
| **C3**           | ✅ DONE    | Nâng cấp `/analysis/:sessionId?` (AI Workbench, bộ parse bảng GFM gốc trong `Markdown.tsx`, xóa phiên, gợi ý câu hỏi, auto-scroll, sao chép SQL, bộ đếm ký tự).                                                                                                                                                                                    |
| **C4**           | ✅ DONE    | Nâng cấp `/reports/:reportId?` (Executive Report Cover Card, nút Theo kỳ dữ liệu, kiểm tra ngày) & `/kpi-targets` (Ma trận 4 thẻ KPI + thanh tiến độ đối chiếu thực tế tháng).                                                                                                                                                                     |
| **C5**           | ✅ DONE    | Nâng cấp `/admin/users`, `/admin/roles`, `/admin/audit`, `/me/profile`, `/me/sessions` (thẻ nhóm quyền RBAC có đường phân tách & nút chọn nhóm, lọc hoạt động nhật ký, sao chép SQL).                                                                                                                                                              |
| **D1**           | ✅ DONE    | Đồng bộ hóa thông báo lỗi tiếng Việt (bao gồm HTTP 429), xử lý biểu đồ mật độ cao và đảm bảo khả năng truy cập bàn phím (`scrollable-region-focusable`).                                                                                                                                                                                           |
| **E1 / UV1–UV6** | ✅ DONE    | Hoàn tất chuyển đổi thị giác toàn diện **Cobalt v3** và chạy kiểm chứng `e2e/visual-qa.spec.ts` trên toàn bộ 13 màn hình (12 màn hình sau đăng nhập + cổng xác thực `/callback`) × 3 viewports (`1440×900`, `768×1024`, `390×844`) × 2 themes (`light`, `dark`), xuất và kiểm tra trực tiếp bộ ảnh chụp PNG trong `frontend/test-results/visual/`. |

---

## 7. Phụ thuộc Backend & Giới hạn Đã biết (Backend Dependencies)

Các chức năng dưới đây backend hiện chưa có endpoint; Frontend sẽ **không tự chế nút giả** mà chỉ hiển thị những thao tác được backend hỗ trợ thật:

1. **Đổi tên phiên chat AI:** Backend chưa có `PUT /api/v1/analysis/sessions/{id}`. Giải pháp FE: Cho phép đặt tiêu đề tùy chọn lúc tạo phiên (`POST /api/v1/analysis/sessions` đã hỗ trợ `title`) hoặc để backend tự sinh `"Phân tích <Tên dataset>"`.
2. **Xóa báo cáo đã tạo:** Backend chưa có `DELETE /api/v1/reports/{id}`. Giải pháp FE: Không hiển thị nút xóa báo cáo giả.
3. **Thu hồi / Gửi lại lời mời thành viên đang ở trạng thái `Invited`:** Backend chưa có `DELETE /api/v1/users/invitations/{id}`. Giải pháp FE: Hiển thị rõ trạng thái `Chờ nhận lời mời` và cho phép gán lại vai trò, không hiển thị nút hủy lời mời giả.
4. **Xóa vai trò tùy chỉnh:** Backend chưa có `DELETE /api/v1/roles/{id}`. Giải pháp FE: Cho phép tạo mới và chỉnh sửa tên/mô tả/quyền của vai trò tùy chỉnh.
