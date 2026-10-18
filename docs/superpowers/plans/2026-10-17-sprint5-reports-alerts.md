# Sprint 5: Báo cáo AI, xuất file, cảnh báo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người dùng tạo báo cáo AI cho một dataset và một kỳ: Worker gọi agent `POST /report`, lưu JSON, sinh PDF và Excel lên RustFS, gửi thông báo. Người dùng đặt mục tiêu KPI theo tháng; job mỗi giờ sinh cảnh báo khi KPI chậm hơn tiến độ. FE có trang Báo cáo, trang Mục tiêu KPI và chuông thông báo (poll 30 giây).

**Architecture:** API ghi `reports` + publish `ReportRequested` qua outbox. `ReportGenerationConsumer` ở Worker gọi `IAiAgentClient.ReportAsync`, render PDF (QuestPDF, biểu đồ là SVG tự sinh) và Excel (ClosedXML), upload blob, chuyển report `Completed` và tạo `notifications` trong cùng transaction. Hết retry thì `ReportFaultConsumer` chuyển `Failed` (message nằm ở queue `_error` của MassTransit, chính là dead-letter). `AlertScheduler` (BackgroundService ở Worker) mỗi giờ publish `AlertEvaluationRequested(TenantId, Today)` cho từng tenant; consumer chạy trong tenant đó (giữ RLS), so KPI tháng với `kpi_targets`.

**Tech Stack:** .NET 9, EF Core 9 + Npgsql, MassTransit 8.5.10 (outbox), QuestPDF 2026.8.0, ClosedXML 0.105.1, xUnit + Testcontainers; React 19 + TanStack Query + Recharts + react-markdown + MSW/Vitest.

**Spec:** `docs/superpowers/specs/2026-10-16-agent-integration-design.md` (mục 5.2, 7, 8 Reports, 9 Sprint 5). Bàn giao: `backend/PROGRESS.md`, `frontend/PROGRESS.md`. Thiết kế gốc: `backend/backend-web-design.md` (6.1 `reports`, `kpi_targets`; 7.2 Reports, Alerts & Notifications; 9 Worker). Hợp đồng agent: `business-analytics-agent/app/report.py`, `app/main.py` (commit `589ef5b`).

## Global Constraints

- Body agent `POST /report` (snake_case): `{"from": "yyyy-MM-dd", "to": "yyyy-MM-dd", "region": string|null, "scope": {"tenant_id", "dataset_ids": [<đúng 1 uuid>]}}`, header `X-API-Key`. Response: `{period{from,to,region}, kpis{revenue, gross_profit, gross_margin_pct, orders, units, discount, avg_order_value}, sections[{title, table[{<x>, revenue, gross_profit, orders}], chart{type,title,x,y,data}}], summary}`. Có dữ liệu → **6 section** (Theo danh mục, Theo khu vực, Theo kênh bán, Theo phân khúc khách hàng, Top 10 sản phẩm, Doanh thu theo tháng); không có đơn nào → `sections: []` và `summary` là một câu. Mất 5–30 giây.
- Mã lỗi agent như mục 5.3 (giống chat): `400` → `InvalidOperationException`; `401` → log Critical + `ServiceUnavailableException`; mã khác (gồm `502 LLM_ERROR`, `503 DB_ERROR`) và lỗi kết nối → `ServiceUnavailableException`.
- API (`/api/v1`): `POST /reports {type: "ai_summary", from, to, region?, datasetIds}` → `202 {id}`; `GET /reports/{id}`; `GET /reports/{id}/download?format=pdf|xlsx`. Thêm `GET /reports` (phân trang), `GET /notifications?unread=true`, `PUT /notifications/{id}/read`, `GET/PUT/DELETE /kpi-targets`.
- Quyền: tạo báo cáo và tải file cần `report.export`; xem danh sách/chi tiết cần `report.read`; đọc mục tiêu KPI cần `kpi.read`; sửa cần `kpi.manage`; thông báo chỉ cần đăng nhập. Viewer có `report.read` nhưng không có `report.export`.
- `kpi_targets(id, tenant_id, dataset_id, kpi_code, month date, target numeric)`; `month` là ngày đầu tháng.
- Thông báo dùng polling `GET /notifications?unread=true` mỗi **30 giây**, không SignalR.
- Cảnh báo: job **mỗi giờ**; KPI tháng hiện tại thấp hơn mục tiêu nhân tỉ lệ ngày đã qua thì sinh notification.
- Retry của consumer dùng `Messaging:RetryIntervalsMs` sẵn có (prod 1s/5s/15s, test 100ms/100ms); hết retry → queue `_error` + `Fault<T>`.
- Package mới: backend chỉ `QuestPDF` 2026.8.0 (Infrastructure); ClosedXML chuyển từ chỉ-test sang Infrastructure. Frontend không thêm package. QuestPDF dùng `LicenseType.Community` (miễn phí khi doanh thu < 1 triệu USD).
- Chuỗi giao diện, nội dung PDF/Excel và message lỗi tiếng Việt. Commit message conventional commits tiếng Anh, **không** có dòng `Co-Authored-By`.

**Quyết định của plan (lệch nhẹ so với spec/thiết kế, ghi vào PROGRESS.md ở Task 8):**
- P1. `kpi_targets` có thêm `dataset_id`. Lý do: KPI luôn tính trên đúng 1 dataset (spec 5.1: gộp dataset có thể cộng trùng); không có dataset thì không biết so với dữ liệu nào.
- P2. Chỉ đặt mục tiêu cho KPI cộng dồn được: `revenue`, `gross_profit`, `orders`, `units`. `gross_margin_pct`/`avg_order_value` là tỉ lệ, không chia theo ngày được; `discount` cao mới là xấu. Ngày đã qua = số ngày **trọn** trước hôm nay (`today.Day - 1`); ngày 1 không cảnh báo. Mỗi mục tiêu cảnh báo tối đa **1 lần mỗi ngày** (`last_alerted_on`). Người nhận là người đặt mục tiêu (`created_by`, cập nhật khi sửa).
- P3. `reports` dùng cột riêng (`dataset_id, from_date, to_date, region`) thay cho `parameters jsonb`; có `pdf_key`, `xlsx_key` thay cho một `file_path`. Lý do: kiểu rõ ràng, query/validate dễ, mỗi báo cáo có 2 file.
- P4. Tải file: API stream file từ blob (`Content-Disposition: attachment`), không dùng pre-signed URL. Lý do: RustFS chỉ ở mạng nội bộ/loopback; FE đã có bearer token.
- P5. Danh sách báo cáo dùng chung trong tenant (khác phiên chat là của riêng người tạo): báo cáo là sản phẩm cho cả tổ chức xem.
- P6. HttpClient của agent: `Timeout` 30 giây → **2 phút** vì `/report` mất tới 30 giây (chat không đổi gì: timeout chỉ tính tới khi có header, luồng SSE vẫn dùng `StreamTimeout`).
- P7. Bỏ header `Idempotency-Key` cho `POST /reports` (thiết kế 7.1): mỗi lần bấm là một báo cáo mới, không hại dữ liệu.

## Review Focus

1. **Message bị giao lại sau khi đã xong** (MassTransit redeliver, publish trùng): không gọi agent lần nữa, không tạo thêm notification → test `Redelivered_request_does_not_regenerate` (Task 4).
2. **Nhãn biểu đồ có ký tự đặc biệt / tiếng Việt / rất dài** (`A&B <x>`, tên sản phẩm 200 ký tự): SVG vẫn hợp lệ (escape XML, cắt nhãn), PDF render được không thiếu glyph → `SvgChartTests.Escapes_and_truncates_labels`, `ReportPdfRendererTests.Renders_vietnamese_text` (Task 3).
3. **Kỳ không có dữ liệu** (agent trả `sections: []`): báo cáo vẫn `Completed`, PDF và Excel vẫn mở được → `ReportPdfRendererTests.Empty_report_renders`, `ReportExcelRendererTests.Empty_report_has_overview_only` (Task 3).
4. **Tải file khi chưa xong / báo cáo của tenant khác**: `409` "Báo cáo chưa sẵn sàng." / `404` → test `Download_before_completed_is_409_and_other_tenant_404` (Task 4).
5. **Job chạy mỗi giờ**: một mục tiêu chậm tiến độ chỉ sinh 1 notification mỗi ngày → test `Alert_fires_once_per_day` (Task 5).

---

## File Structure

| File | Trách nhiệm |
|---|---|
| `backend/src/ProfitBrain.Application/Abstractions/IAiAgentClient.cs` | + `ReportAsync`, `AgentReportRequest` |
| `backend/src/ProfitBrain.Infrastructure/Agent/AiAgentClient.cs`, `AgentSetup.cs` | Gọi `/report`, chung mapping lỗi; timeout 2 phút |
| `backend/src/ProfitBrain.Domain/Notifications/Notification.cs` | Entity thông báo |
| `backend/src/ProfitBrain.Application/Notifications/NotificationFeatures.cs` | List chưa đọc, đánh dấu đã đọc |
| `backend/src/ProfitBrain.Domain/Reports/Report.cs` | Entity + chuyển trạng thái |
| `backend/src/ProfitBrain.Application/Reports/ReportFeatures.cs` | Tạo/list/get/download |
| `backend/src/ProfitBrain.Contracts/Reports/ReportMessages.cs`, `Contracts/Alerts/AlertMessages.cs` | `ReportRequested`, `AlertEvaluationRequested` |
| `backend/src/ProfitBrain.Infrastructure/Reports/*` | `AgentReport` (model đọc JSON), `SvgChart`, `MarkdownLite`, `ReportPdfRenderer`, `ReportExcelRenderer`, `ReportLabels`, `Fonts/*`, consumer + fault consumer |
| `backend/src/ProfitBrain.Domain/Analytics/KpiTarget.cs` | Entity mục tiêu |
| `backend/src/ProfitBrain.Application/Analytics/KpiTargetFeatures.cs`, `AlertRule.cs` | API mục tiêu, quy tắc cảnh báo |
| `backend/src/ProfitBrain.Infrastructure/Alerts/*` | `AlertEvaluationConsumer`, `AlertScheduler` |
| `backend/src/ProfitBrain.Infrastructure/WorkerSetup.cs` | Thay `AddDatasetWorker`: mọi consumer + agent + scheduler |
| `frontend/src/features/notifications/*`, `features/reports/*`, `features/targets/*` | Chuông, trang Báo cáo, trang Mục tiêu KPI |

---

### Task 1: `IAiAgentClient.ReportAsync`

**Files:**
- Modify: `backend/src/ProfitBrain.Application/Abstractions/IAiAgentClient.cs`, `backend/src/ProfitBrain.Infrastructure/Agent/AiAgentClient.cs`, `AgentSetup.cs` (`client.Timeout = TimeSpan.FromMinutes(2)`, sửa comment), `backend/src/ProfitBrain.Identity/UnavailableDataServices.cs` (stub ném `ServiceUnavailableException`)
- Modify: `backend/tests/ProfitBrain.IntegrationTests/Support/FakeAgent.cs`
- Test: `backend/tests/ProfitBrain.UnitTests/Agent/AiAgentClientTests.cs`

**Interfaces:**
- Produces (Application):
  ```csharp
  /// Lỗi như StreamChatAsync. Trả nguyên JSON của agent (Clone) để lưu jsonb.
  Task<JsonElement> ReportAsync(AgentReportRequest request, CancellationToken ct);
  public sealed record AgentReportRequest(DateOnly From, DateOnly To, string? Region, AgentScope Scope);
  ```
- Produces (test support): `FakeAgent` phân biệt path. `/report` dùng kịch bản riêng `void ScriptReport(Guid datasetId, Scenario scenario)`; chưa đăng ký → `Report(SampleReport)`. `public const string SampleReport` là JSON hợp lệ có `period`, đủ 7 KPI (`revenue: 3000`, `orders: 4`, …), 2 section (`Theo danh mục` bar x=`category`, `Doanh thu theo tháng` line x=`month`) và `summary: "## Nhận xét\n- Doanh thu **tăng**.\n## Đề xuất\n- Giữ giá."`. `static Scenario Report(string json)` → 200 JSON. Các kịch bản `Status`, `Unreachable` dùng lại cho `/report`. `Requests` vẫn ghi mọi body; thêm `int ReportCallsFor(Guid datasetId)` (đếm request có path `/report`, nên `Received` thêm field `string Path`).

- [ ] **Step 1: Viết test** trong `AiAgentClientTests`:
  - `Report_sends_dates_and_scope`: `ReportAsync(new(new(2025,1,1), new(2025,12,31), null, new(tenant,[ds])))` → body `from == "2025-01-01"`, `to == "2025-12-31"`, `region` là JSON null, `scope.dataset_ids[0] == ds`; kết quả `GetProperty("kpis").GetProperty("revenue").GetDecimal() == 3000`.
  - `Report_llm_error_is_unavailable`: `ScriptReport(ds, Status(502))` → `ServiceUnavailableException`, gọi 1 lần.
  - `Report_bad_request_is_programming_error`: `Status(400)` → `InvalidOperationException`.
- [ ] **Step 2: Chạy** `dotnet test tests/ProfitBrain.UnitTests --filter AiAgentClientTests` — Expected: lỗi biên dịch.
- [ ] **Step 3: Viết `ReportAsync`.** Tách phần gửi + mapping lỗi đang có của `StreamChatAsync` thành `private async Task<HttpResponseMessage> SendAsync(string path, object body, HttpCompletionOption, CancellationToken)` dùng cho cả hai, để mapping lỗi chỉ có một chỗ. `ReportAsync` đọc body bằng `JsonDocument.ParseAsync` rồi `RootElement.Clone()`. Sửa `FakeAgent`.
- [ ] **Step 4: Chạy** `dotnet test tests/ProfitBrain.UnitTests --filter AiAgentClientTests` rồi `dotnet test tests/ProfitBrain.IntegrationTests --filter "AnalysisChatTests|AgentClientTests"` — Expected: PASS hết (chat không đổi hành vi).
- [ ] **Step 5: Commit**
```bash
git add backend
git commit -m "feat(backend): agent report client"
```

---

### Task 2: Thông báo — bảng và API

**Files:**
- Create: `backend/src/ProfitBrain.Domain/Notifications/Notification.cs`, `backend/src/ProfitBrain.Infrastructure/Persistence/Configurations/NotificationConfiguration.cs`, migration `AddNotifications` (`RowLevelSecurity.Enable(["notifications"])` như `AddAnalysis`)
- Modify: `AppDbContext.cs` (DbSet + query filter tenant), `IApplicationDbContext.cs`
- Create: `backend/src/ProfitBrain.Application/Notifications/NotificationFeatures.cs`, `backend/src/ProfitBrain.Api/Endpoints/NotificationEndpoints.cs`; Modify: `ApiEndpoints.cs`
- Test: `backend/tests/ProfitBrain.IntegrationTests/NotificationApiTests.cs`

**Interfaces:**
- Produces (Domain): `public sealed class Notification : ITenantOwned { Guid Id, TenantId, UserId; string Type; string Title; string Body; string? Link; DateTimeOffset CreatedAt; DateTimeOffset? ReadAt; static Notification Create(Guid tenantId, Guid userId, string type, string title, string body, string? link, DateTimeOffset now); void MarkRead(DateTimeOffset now) }` (đọc rồi thì giữ `ReadAt` cũ). Type: `public static class NotificationTypes { ReportCompleted = "report.completed", ReportFailed = "report.failed", KpiAlert = "kpi.alert" }`. Cột `title` ≤ 200, `body` ≤ 2000, `link` ≤ 500; index `(tenant_id, user_id, created_at)`.
- Produces (API, không cần permission, scope `api` mặc định):
  - `GET /notifications?unread=true|false` → `{ items: NotificationDto[], unreadCount: int }`, 50 cái mới nhất của **user hiện tại**. `NotificationDto(Guid Id, string Type, string Title, string Body, string? Link, DateTimeOffset CreatedAt, DateTimeOffset? ReadAt)`.
  - `PUT /notifications/{id}/read` → 204; của người khác → 404.
  - `POST /notifications/read-all` → 204.

- [ ] **Step 1: Viết `NotificationApiTests`** (seed bằng `factory.AdminDb` hoặc DbContext có tenant):
  - `Lists_only_own_unread_newest_first`: seed 2 cái cho AdminA (1 đã đọc) + 1 cho user khác cùng tenant → `unread=true` trả 1 item, `unreadCount == 1`; không có `unread` → 2 item, mới nhất trước.
  - `Mark_read_and_read_all`: PUT read → `unreadCount` giảm; PUT id của user khác → 404; `read-all` → `unreadCount == 0`.
  - `Other_tenant_sees_nothing`: user tenant B → `items` rỗng.
- [ ] **Step 2: Chạy** `dotnet test tests/ProfitBrain.IntegrationTests --filter NotificationApiTests` — Expected: lỗi biên dịch.
- [ ] **Step 3: Viết entity, configuration, migration (lệnh `dotnet ef migrations add` trong PROGRESS.md), features, endpoint.**
- [ ] **Step 4: Chạy lại** — Expected: PASS 3/3; `--filter "SchemaTests|Rls"` vẫn PASS.
- [ ] **Step 5: Commit**
```bash
git add backend
git commit -m "feat(backend): user notifications with unread polling API"
```

---

### Task 3: Render báo cáo — PDF và Excel

**Files:**
- Modify: `Directory.Packages.props` (`QuestPDF` 2026.8.0; bỏ comment "Chỉ dùng trong test" của ClosedXML, chuyển sang nhóm "Messaging and storage"), `ProfitBrain.Infrastructure.csproj` (`QuestPDF`, `ClosedXML`, `<EmbeddedResource Include="Reports\Fonts\*.ttf" />`)
- Create: `backend/src/ProfitBrain.Infrastructure/Reports/AgentReport.cs`, `SvgChart.cs`, `MarkdownLite.cs`, `ReportLabels.cs`, `ReportPdfRenderer.cs`, `ReportExcelRenderer.cs`, `Fonts/NotoSans-Regular.ttf`, `Fonts/NotoSans-Bold.ttf`, `Fonts/OFL.txt`
- Test: `backend/tests/ProfitBrain.UnitTests/Reports/SvgChartTests.cs`, `MarkdownLiteTests.cs`, `ReportPdfRendererTests.cs`, `ReportExcelRendererTests.cs`

**Interfaces:**
- Produces (Infrastructure, `internal`, `InternalsVisibleTo` UnitTests đã có):
  - `sealed record AgentReport(ReportPeriod Period, IReadOnlyDictionary<string, decimal> Kpis, IReadOnlyList<ReportSection> Sections, string Summary) { static AgentReport Parse(JsonElement json) }`; `record ReportPeriod(DateOnly From, DateOnly To, string? Region)`; `record ReportSection(string Title, IReadOnlyList<IReadOnlyDictionary<string, JsonElement>> Table, ReportChart Chart)`; `record ReportChart(string Type, string Title, string X, string Y)` (dữ liệu chart = `Table`).
  - `static class ReportLabels`: `Kpis` = danh sách theo thứ tự `(code, label, isPercent)`: revenue "Doanh thu", gross_profit "Lợi nhuận gộp", gross_margin_pct "Biên lợi nhuận gộp (%)", orders "Số đơn", units "Số lượng bán", discount "Chiết khấu", avg_order_value "Giá trị đơn trung bình"; `Column(string key)`: revenue "Doanh thu", gross_profit "Lợi nhuận gộp", orders "Số đơn", category "Danh mục", region "Khu vực", channel "Kênh bán", customer_segment "Phân khúc", product_name "Sản phẩm", month "Tháng", khác → giữ nguyên key. Số định dạng `vi-VN` `N0` (phần trăm `N2`).
  - `static class SvgChart { static string? Render(ReportSection s, int width = 520, int height = 240) }`: `null` khi bảng rỗng. Bar: mỗi dòng một `<rect class="bar">`; line: một `<polyline>` + `<circle>` mỗi điểm; pie: tối đa 5 lát + "Khác" gộp phần còn lại (như `AgentChart.tsx`), mỗi lát một `<path class="slice">`. Màu theo thứ tự `#2563eb, #0d9488, #d97706, #db2777, #7c3aed`, "Khác" `#9ca3af`. Nhãn trục x cắt còn 14 ký tự + "…", mọi text qua `SecurityElement.Escape`. Giá trị y lấy theo `Chart.Y`, không phải số → 0.
  - `static class MarkdownLite { static IReadOnlyList<MdBlock> Parse(string markdown) }`; `abstract record MdBlock(string Text)`, `Heading`, `Bullet`, `Paragraph`. Dòng `#`…`######` + cách → Heading; `- `/`* `/`1. ` → Bullet; dòng trống tách đoạn; bỏ dấu `**`, `__`, `` ` ``.
  - `static class ReportPdfRenderer { static byte[] Render(AgentReport report, string datasetName) }`: A4, font "Noto Sans" (đăng ký từ embedded resource một lần trong static ctor cùng `QuestPDF.Settings.License = LicenseType.Community`). Thứ tự: tiêu đề "Báo cáo kinh doanh — {datasetName}", dòng kỳ "Từ dd/MM/yyyy đến dd/MM/yyyy" (+ " · Khu vực: {region}"), bảng 7 KPI, mỗi section (tiêu đề, `.Svg(svg)` nếu có, bảng các cột theo `ReportLabels.Column`), rồi phần summary theo `MarkdownLite`; footer "Trang x/y".
  - `static class ReportExcelRenderer { static byte[] Render(AgentReport report, string datasetName) }`: sheet "Tổng quan" (tiêu đề, kỳ, bảng KPI dạng số, rồi summary mỗi block một dòng); mỗi section một sheet tên = tiêu đề (bỏ `[]:*?/\`, cắt 31 ký tự), hàng đầu là nhãn cột, giá trị số là ô số.
  - Font: tải `NotoSans-Regular.ttf`, `NotoSans-Bold.ttf` và `OFL.txt` từ `https://github.com/notofonts/notofonts.github.io/tree/main/fonts/NotoSans/hinted/ttf` (giấy phép OFL, đi kèm repo).

- [ ] **Step 1: Viết test:**
  - `SvgChartTests`: `Bar_has_one_rect_per_row` (3 dòng → 3 `class="bar"`, XML parse được bằng `XDocument.Parse`); `Pie_folds_extra_slices_into_other` (7 dòng → 6 `class="slice"`, có text "Khác"); `Line_has_point_per_row`; `Escapes_and_truncates_labels` (nhãn `"A&B <x>"` và một nhãn 200 ký tự → `XDocument.Parse` không lỗi, có `A&amp;B &lt;x&gt;`, không có chuỗi 200 ký tự); `Empty_table_returns_null`.
  - `MarkdownLiteTests`: `"## Nhận xét\n- Doanh thu **tăng** 5%.\n\nĐoạn văn."` → `[Heading("Nhận xét"), Bullet("Doanh thu tăng 5%."), Paragraph("Đoạn văn.")]`.
  - `ReportPdfRendererTests` (dựng `AgentReport.Parse(FakeAgent.SampleReport)` — FakeAgent đã được link sang UnitTests): `Renders_vietnamese_text` (bật `QuestPDF.Settings.CheckIfAllTextGlyphsAreAvailable = true`; kết quả bắt đầu bằng `%PDF`, dài > 1000 byte); `Empty_report_renders` (`sections: []`, summary một câu → vẫn `%PDF`).
  - `ReportExcelRendererTests`: `Has_overview_and_one_sheet_per_section` (mở bằng `XLWorkbook` → sheet `["Tổng quan", "Theo danh mục", "Doanh thu theo tháng"]`; ô doanh thu tổng quan là số 3000); `Empty_report_has_overview_only`; `Sheet_names_are_sanitized` (tiêu đề `"Top/10: sản phẩm bán chạy nhất năm nay"` → tên ≤ 31 ký tự, không có `/` `:`).
- [ ] **Step 2: Chạy** `dotnet test tests/ProfitBrain.UnitTests --filter "FullyQualifiedName~Reports"` — Expected: lỗi biên dịch.
- [ ] **Step 3: Thêm package, font, viết các class.**
- [ ] **Step 4: Chạy lại** — Expected: PASS hết. Ghi PDF mẫu ra scratchpad (`File.WriteAllBytes` trong một lần chạy tay, không commit) và mở xem tiếng Việt, biểu đồ hiển thị đúng.
- [ ] **Step 5: Commit**
```bash
git add backend
git commit -m "feat(backend): render agent reports to PDF and Excel"
```

---

### Task 4: Báo cáo — API, outbox, consumer

**Files:**
- Create: `backend/src/ProfitBrain.Domain/Reports/Report.cs`, `Infrastructure/Persistence/Configurations/ReportConfiguration.cs`, migration `AddReports` (RLS `reports`)
- Modify: `AppDbContext.cs`, `IApplicationDbContext.cs`
- Create: `backend/src/ProfitBrain.Contracts/Reports/ReportMessages.cs`, `backend/src/ProfitBrain.Application/Reports/ReportFeatures.cs`, `ReportBlobKeys.cs`, `backend/src/ProfitBrain.Api/Endpoints/ReportEndpoints.cs`; Modify: `ApiEndpoints.cs`
- Create: `backend/src/ProfitBrain.Infrastructure/Reports/ReportGenerationConsumer.cs`, `ReportFaultConsumer.cs`
- Create: `backend/src/ProfitBrain.Infrastructure/WorkerSetup.cs` (`AddWorker` thay `AddDatasetWorker`; xoá `DatasetWorkerSetup.cs`, chuyển phần đăng ký dataset vào); Modify: `Messaging/TenantConsumeFilter.cs` (`Fault<ReportRequested>`), `ProfitBrain.Worker/Program.cs`, `ProfitBrain.Worker/appsettings*.json` nếu cần section `Agent`
- Modify: `tests/ProfitBrain.IntegrationTests/Support/WorkerHost.cs` (`StartAsync(settings, FakeAgent agent)`, gọi `AddWorker` rồi `AddHttpClient<IAiAgentClient, AiAgentClient>().ConfigurePrimaryHttpMessageHandler(() => agent)`), `ApiFactory.cs`
- Test: `backend/tests/ProfitBrain.IntegrationTests/ReportTests.cs`, `backend/tests/ProfitBrain.UnitTests/Reports/ReportTests.cs` (domain); Modify: `AgentParityTests.cs`

**Interfaces:**
- Consumes: Task 1 `ReportAsync`; Task 2 `Notification.Create`, `NotificationTypes`; Task 3 `AgentReport.Parse`, `ReportPdfRenderer.Render`, `ReportExcelRenderer.Render`.
- Produces (Domain): `enum ReportStatus { Pending = 0, Completed = 1, Failed = 2 }`; `public sealed class Report : ITenantOwned { Guid Id, TenantId, DatasetId, CreatedBy; string Type; DateOnly From, To; string? Region; ReportStatus Status; string? Result (jsonb); string? PdfKey, XlsxKey, Error; DateTimeOffset CreatedAt; DateTimeOffset? CompletedAt; static Report Request(...); void Complete(string resultJson, string pdfKey, string xlsxKey, DateTimeOffset now); void Fail(string error, DateTimeOffset now) }` — `Complete`/`Fail` chỉ hợp lệ khi `Pending` (khác → `InvalidOperationException`). `const string AiSummary = "ai_summary"`. Index `(tenant_id, created_at)`.
- Produces (Contracts): `public sealed record ReportRequested(Guid TenantId, Guid ReportId) : ITenantMessage;`
- Produces (Application): `ReportBlobKeys.Pdf(tenantId, reportId)` = `tenants/{t}/reports/{r}.pdf`, `.Xlsx` tương tự; `ReportDto(Guid Id, string Type, Guid DatasetId, string DatasetName, DateOnly From, DateOnly To, string? Region, string Status, string? Error, DateTimeOffset CreatedAt, DateTimeOffset? CompletedAt, JsonElement? Result)` (`Result` chỉ có ở GET theo id).
  - `CreateReportCommand(string Type, DateOnly From, DateOnly To, string? Region, IReadOnlyList<Guid> DatasetIds) : IRequest<Guid>` — validator: `Type == "ai_summary"`, đúng 1 dataset, `From <= To`, tối đa 3660 ngày, `Region` ≤ 500 (dùng message như `AnalyticsFilterRules`); handler: dataset không có → 404, chưa có `current_version_id` → 409 "Dataset chưa có dữ liệu sẵn sàng."; thêm `Report` + `PublishAsync(ReportRequested)` + `SaveChanges`.
  - `ListReportsQuery(int Page = 1, int PageSize = 20) : IRequest<PagedResult<ReportDto>>`, `GetReportQuery(Guid Id) : IRequest<ReportDto>`, `GetReportFileQuery(Guid Id, string Format) : IRequest<ReportFile>` với `ReportFile(Stream Content, string ContentType, string FileName)`; `Format` ∉ {pdf, xlsx} → 400; report chưa `Completed` → 409 "Báo cáo chưa sẵn sàng."; `FileName` = `bao-cao-{from:yyyyMMdd}-{to:yyyyMMdd}.{format}`.
- Produces (API): `POST /reports` (`report.export`) → `202 {id}` + header `Location: /api/v1/reports/{id}`; `GET /reports`, `GET /reports/{id}` (`report.read`); `GET /reports/{id}/download?format=` (`report.export`) → `Results.File(stream, contentType, fileName)`.
- Produces (Worker):
  - `ReportGenerationConsumer : IConsumer<ReportRequested>`: report không có hoặc khác `Pending` → return (idempotent). Gọi `ReportAsync(new(From, To, Region, new(TenantId, [DatasetId])))`, `AgentReport.Parse`, render 2 file, upload (`application/pdf`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`), `Complete(json.GetRawText(), …)`, thêm notification `ReportCompleted` cho `CreatedBy`: title "Báo cáo đã sẵn sàng", body "Báo cáo {datasetName} từ dd/MM/yyyy đến dd/MM/yyyy đã tạo xong.", link `/reports/{id}`; `SaveChanges`. Lỗi nào cũng ném ra để MassTransit retry.
  - `ReportFaultConsumer : IConsumer<Fault<ReportRequested>>`: theo mẫu `DatasetFaultConsumer` (ChangeTracker.Clear, chỉ khi còn `Pending`), `Fail("Không tạo được báo cáo, vui lòng thử lại.")`, notification `ReportFailed` title "Tạo báo cáo thất bại", link `/reports/{id}`; log Error kèm exception đầu tiên.
  - `WorkerSetup.AddWorker(this IServiceCollection, IConfiguration)`: những gì `AddDatasetWorker` đang đăng ký + `AddAiAgent(configuration)` + `AddMessaging` với mọi consumer (dataset, report, fault; alert ở Task 5).

- [ ] **Step 1: Viết test:**
  - Unit `ReportTests` (domain): `Complete_only_from_pending`, `Fail_only_from_pending`.
  - Integration `ReportTests` (import `DatasetTestFiles.KpiCsv()` bằng `DatasetApi.ImportReadyAsync`, helper `WaitForStatusAsync(id, status, 60s)` poll `GET /reports/{id}`):
    - `Generates_report_with_files_and_notification`: POST `{type:"ai_summary", from:"2025-01-01", to:"2025-12-31", datasetIds:[ds]}` → 202 có `id`; chờ `Completed`; `result.kpis.revenue == 3000`; agent nhận body `from == "2025-01-01"`, `scope.dataset_ids[0] == ds`; download `pdf` → `application/pdf`, bắt đầu `%PDF`, `Content-Disposition` chứa `bao-cao-20250101-20251231.pdf`; download `xlsx` mở được bằng `XLWorkbook`; `GET /notifications?unread=true` có `type == "report.completed"`, `link == "/reports/{id}"`.
    - `Agent_failure_retries_then_fails_report`: `ScriptReport(ds, Status(503))` → chờ `Failed`, `error == "Không tạo được báo cáo, vui lòng thử lại."`; `ReportCallsFor(ds) == 3` (1 lần + 2 retry của test); có notification `report.failed`.
    - `Redelivered_request_does_not_regenerate`: sau khi `Completed`, publish lại `ReportRequested(TenantA, id)` bằng `IBus` của `factory.Worker` → chờ 2 giây → `ReportCallsFor(ds)` không đổi, số notification `report.completed` vẫn 1.
    - `Validates_request`: 2 dataset → 400; `type: "x"` → 400; `from > to` → 400; dataset không có version → 409; dataset không tồn tại → 404.
    - `Permissions`: Viewer POST → 403; Viewer `GET /reports` → 200; Viewer download → 403.
    - `Download_before_completed_is_409_and_other_tenant_404`: seed thẳng một `Report.Request(...)` của tenant A vào DB bằng `factory.AdminDb` (không publish, nên giữ `Pending`) → download → 409 "Báo cáo chưa sẵn sàng."; user tenant B `GET /reports/{id}` → 404; `format=doc` → 400.
  - `AgentParityTests.Report_2025_has_six_sections_and_renders` (`[AgentFact]`, dùng dataset `sales.csv` đã import ở fixture): gọi thẳng agent thật `POST /report` cho `2025-01-01..2025-12-31` → `sections` có đúng 6 tiêu đề như Global Constraints; `ReportPdfRenderer.Render(AgentReport.Parse(json), "sales")` bắt đầu `%PDF`; `ReportExcelRenderer.Render` có 7 sheet.
- [ ] **Step 2: Chạy** `dotnet test tests/ProfitBrain.IntegrationTests --filter "ReportTests|AgentParityTests"` — Expected: lỗi biên dịch.
- [ ] **Step 3: Viết entity, migration, contracts, features, endpoint, consumer, `WorkerSetup`; sửa `WorkerHost`, `Worker/Program.cs`.**
- [ ] **Step 4: Chạy lại** — Expected: PASS hết (AgentParityTests chạy khi có repo agent). Chạy `dotnet test tests/ProfitBrain.ArchitectureTests` — Expected: PASS.
- [ ] **Step 5: Commit**
```bash
git add backend
git commit -m "feat(backend): AI summary reports generated by the worker with PDF and Excel export"
```

---

### Task 5: Mục tiêu KPI và cảnh báo

**Files:**
- Create: `backend/src/ProfitBrain.Domain/Analytics/KpiTarget.cs`, `Infrastructure/Persistence/Configurations/KpiTargetConfiguration.cs`, migration `AddKpiTargets` (RLS `kpi_targets`)
- Modify: `AppDbContext.cs`, `IApplicationDbContext.cs`
- Create: `backend/src/ProfitBrain.Application/Analytics/KpiTargetFeatures.cs`, `AlertRule.cs`; Modify: `KpiFeatures.cs` (tách query tổng thành `KpiQueries.TotalsAsync`)
- Create: `backend/src/ProfitBrain.Contracts/Alerts/AlertMessages.cs`, `backend/src/ProfitBrain.Infrastructure/Alerts/AlertEvaluationConsumer.cs`, `AlertScheduler.cs`; Modify: `WorkerSetup.cs`, `AnalyticsEndpoints.cs` (hoặc `KpiTargetEndpoints.cs` mới)
- Test: `backend/tests/ProfitBrain.UnitTests/Analytics/AlertRuleTests.cs`, `backend/tests/ProfitBrain.IntegrationTests/KpiTargetTests.cs`

**Interfaces:**
- Produces (Domain): `public sealed class KpiTarget : ITenantOwned { Guid Id, TenantId, DatasetId, CreatedBy; string KpiCode; DateOnly Month; decimal Target; DateOnly? LastAlertedOn; DateTimeOffset UpdatedAt; void Update(decimal target, Guid userId, DateTimeOffset now); void MarkAlerted(DateOnly day) }`. Unique `(tenant_id, dataset_id, kpi_code, month)`; FK dataset cascade.
- Produces (Application):
  - `public static class AlertRule { static readonly string[] TargetableKpis = ["revenue", "gross_profit", "orders", "units"]; static decimal? ExpectedToDate(decimal target, DateOnly month, DateOnly today) }` — `today` ngoài tháng `month` hoặc `today.Day == 1` → `null`; khác → `target * (today.Day - 1) / DaysInMonth`. Cảnh báo khi `actual < expected`.
  - `public static class KpiQueries { static Task<KpiTotals> TotalsAsync(IQueryable<CurrentSale> sales, CancellationToken ct) }` — thân lấy từ `GetKpiSummaryHandler.TotalsAsync`; handler gọi lại nó.
  - `ListKpiTargetsQuery(Guid DatasetId, DateOnly Month) : IRequest<IReadOnlyList<KpiTargetDto>>` (`kpi.read`); `UpsertKpiTargetCommand(Guid DatasetId, DateOnly Month, string KpiCode, decimal Target) : IRequest<KpiTargetDto>` (`kpi.manage`; validator: `Month.Day == 1` "Tháng phải là ngày đầu tháng.", `KpiCode` ∈ `TargetableKpis`, `Target > 0`; dataset không có → 404); `DeleteKpiTargetCommand(Guid Id)` (`kpi.manage`, không có → 404). `KpiTargetDto(Guid Id, Guid DatasetId, string KpiCode, DateOnly Month, decimal Target)`.
- Produces (API): `GET /kpi-targets?datasetId=&month=yyyy-MM-01`, `PUT /kpi-targets` (body = command, trả 200 dto), `DELETE /kpi-targets/{id}` → 204.
- Produces (Contracts): `public sealed record AlertEvaluationRequested(Guid TenantId, DateOnly Today) : ITenantMessage;`
- Produces (Worker):
  - `AlertEvaluationConsumer`: lấy mục tiêu có `Month` = tháng của `Today` và `LastAlertedOn != Today`, dataset còn và có version; tính `actual` qua `KpiQueries.TotalsAsync` trên `current_sales` từ ngày 1 đến `Today - 1` (lấy số theo `KpiCode`); thấp hơn `ExpectedToDate` → notification `KpiAlert` cho `CreatedBy`: title "KPI chậm tiến độ: {nhãn KPI}", body "{nhãn} tháng MM/yyyy của {dataset} đạt {actual:N0}, thấp hơn mức cần đạt theo tiến độ {expected:N0} (mục tiêu {target:N0}).", link `/dashboard?dataset={datasetId}`; `MarkAlerted(Today)`. Một `SaveChanges` ở cuối. Nhãn KPI dùng `ReportLabels.Kpis`.
  - `AlertScheduler : BackgroundService` với `PeriodicTimer(TimeSpan.FromHours(1))` (option `Alerts:Interval`), chạy một lần ngay khi start; mỗi lượt gọi `public Task RunOnceAsync(CancellationToken)`: đọc mọi `db.Tenants` (không có RLS) bằng scope mới, publish `AlertEvaluationRequested(tenantId, DateOnly.FromDateTime(clock.GetLocalNow().DateTime))` qua `IPublishEndpoint` (không cần outbox: message là trigger, gửi trùng vô hại vì đã có `LastAlertedOn`). Lỗi một lượt chỉ log, không dừng service. Ngày "hôm nay" theo giờ máy Worker (shortcut ghi comment: chưa có múi giờ theo tenant).

- [ ] **Step 1: Viết test:**
  - `AlertRuleTests`: tháng 2025-01 (31 ngày), target 3100: `today = 2025-01-11` → 1000; `2025-01-01` → null; `2025-02-03` → null; tháng 2026-02 (28 ngày) target 2800, `2026-02-15` → 1400.
  - `KpiTargetTests` (KpiCsv: tháng 1/2025 doanh thu 1000 + 500 trước ngày 21):
    - `Upsert_list_delete`: PUT 2 lần cùng khoá → 1 bản ghi, giá trị mới; GET trả đúng; DELETE → 204, GET rỗng.
    - `Validation_and_permissions`: `month = 2025-01-15` → 400; `kpiCode = "gross_margin_pct"` → 400; `target = 0` → 400; Viewer PUT → 403; Viewer GET → 200.
    - `Alert_fires_when_behind_pace`: target revenue 10000 cho 2025-01 → publish `AlertEvaluationRequested(TenantA, 2025-01-21)` qua `IBus` của Worker → có notification `kpi.alert` cho AdminA, body chứa "1.500" và "6.452" (10000·20/31 làm tròn, định dạng vi-VN).
    - `No_alert_when_on_pace`: target 2000 → không có notification.
    - `Alert_fires_once_per_day`: publish 2 lần cùng `Today` → 1 notification; ngày `2025-01-22` → thêm 1.
    - `Scheduler_publishes_for_each_tenant`: `AlertScheduler` đăng ký `AddSingleton` + `AddHostedService(sp => sp.GetRequiredService<AlertScheduler>())` để test resolve được từ `factory.Worker.Services`. Nếu hôm nay là ngày 1 thì return sớm (không có ngày trọn nào để so). Đặt target revenue `1_000_000_000` cho tháng hiện tại trên dataset KpiCsv (không có dòng nào trong tháng này, actual = 0) → `RunOnceAsync` → trong 10 giây AdminA có notification `kpi.alert`.
- [ ] **Step 2: Chạy** `dotnet test tests/ProfitBrain.UnitTests --filter AlertRuleTests` và `dotnet test tests/ProfitBrain.IntegrationTests --filter KpiTargetTests` — Expected: lỗi biên dịch.
- [ ] **Step 3: Viết entity, migration, features, endpoint, consumer, scheduler; đăng ký trong `WorkerSetup`.**
- [ ] **Step 4: Chạy lại** — Expected: PASS hết; `--filter "KpiSummary|AgentParity"` vẫn PASS (refactor `KpiQueries`).
- [ ] **Step 5: Commit**
```bash
git add backend
git commit -m "feat(backend): monthly KPI targets with hourly pace alerts"
```

---

### Task 6: FE — chuông thông báo, tải file, Markdown dùng chung

**Files:**
- Modify: `frontend/src/api/client.ts` (thêm `apiBlob`), `frontend/src/components/layout/AppShell.tsx` (chuông cạnh `ThemeToggle` ở cả thanh mobile và header sidebar)
- Create: `frontend/src/components/ui/Markdown.tsx` (chuyển cấu hình react-markdown từ `ChatPanel.tsx`: `disallowedElements={['img']} unwrapDisallowed`, link `target="_blank" rel="noopener noreferrer"`); Modify: `ChatPanel.tsx` dùng nó
- Create: `frontend/src/features/notifications/types.ts`, `api.ts`, `NotificationBell.tsx`
- Test: `frontend/src/features/notifications/NotificationBell.test.tsx`; `AppShell.test.tsx` và `AnalysisPage.test.tsx` vẫn PASS

**Interfaces:**
- Produces:
  - `apiBlob(path: string): Promise<{ blob: Blob; fileName: string | null }>` — `withAuthRetry` + `send` với `Accept: */*`, `!res.ok` → `toApiError`; `fileName` đọc `filename=` từ `Content-Disposition`. `downloadBlob(blob, fileName)` trong `lib/download.ts` (tạo `<a download>` + `URL.createObjectURL`, revoke sau khi click).
  - `useNotifications()` → query `['notifications','unread']` gọi `/notifications?unread=true`, `refetchInterval: 30_000`, `refetchIntervalInBackground: false`; `useMarkRead()`, `useMarkAllRead()` invalidate key đó.
  - `<NotificationBell />`: nút icon `Bell`, `aria-label="Thông báo"` (+ `", {n} chưa đọc"` khi n > 0), huy hiệu số (9+ khi > 9); bấm mở popover (dùng `Dialog`/pattern popover có sẵn nếu có, không thì `<div role="dialog">` đóng bằng Esc/click ngoài) liệt kê item (title, body, thời gian `formatDateTime`); bấm item → `markRead` + `navigate(link)`; nút "Đánh dấu đã đọc hết"; rỗng → "Không có thông báo mới".

- [ ] **Step 1: Viết `NotificationBell.test.tsx`** (MSW, fake timers khi cần):
  - `shows unread count`: GET trả 2 item → nút có nhãn "Thông báo, 2 chưa đọc".
  - `opens list and navigates on click`: mở, bấm item `link: '/reports/r1'` → PUT `/notifications/n1/read`, URL thành `/reports/r1`.
  - `read all`: bấm "Đánh dấu đã đọc hết" → POST `/notifications/read-all`.
  - `polls every 30 seconds`: tiến đồng hồ 30 giây → GET lần thứ 2.
- [ ] **Step 2: Chạy** `npx vitest run src/features/notifications` — Expected: FAIL.
- [ ] **Step 3: Viết `apiBlob`, `downloadBlob`, `Markdown`, feature notifications, gắn vào `AppShell`.**
- [ ] **Step 4: Chạy** `npm run typecheck && npm run lint && npx vitest run` — Expected: 0 lỗi, toàn bộ PASS.
- [ ] **Step 5: Commit**
```bash
git add frontend
git commit -m "feat(frontend): notification bell with 30s polling"
```

---

### Task 7: FE — trang Báo cáo và Mục tiêu KPI

**Files:**
- Create: `frontend/src/features/reports/types.ts`, `api.ts`, `ReportsPage.tsx`, `ReportDetail.tsx`; `frontend/src/features/targets/api.ts`, `KpiTargetsPage.tsx`
- Modify: `frontend/src/components/layout/nav.ts` (+ `nav.test.ts`), `frontend/src/app/router.tsx`
- Test: `frontend/src/features/reports/ReportsPage.test.tsx`, `frontend/src/features/targets/KpiTargetsPage.test.tsx`

**Interfaces:**
- Consumes: `useDatasetOptions`, `useBreakdown(…, 'region')` (lấy danh sách khu vực như Dashboard), `AgentChart` (spec chart của report trùng `AgentChartSpec`: `chart` + `data = table`), `KPI_CATALOG`/`kpiFormat` của dashboard để hiện 7 KPI, `Markdown`, `apiBlob`/`downloadBlob` (Task 6).
- Produces:
  - Route `reports/:reportId?` (`report.read`) và `kpi-targets` (`kpi.manage`). Nav sau "Phân tích AI": `{ to: '/reports', label: 'Báo cáo', icon: FileText, permission: ReportRead }`, `{ to: '/kpi-targets', label: 'Mục tiêu KPI', icon: Target, permission: KpiManage }`.
  - `ReportsPage`: cột trái form "Tạo báo cáo" (chỉ hiện khi có `report.export`): Dữ liệu, Từ ngày, Đến ngày (mặc định 1/1 đến 31/12 của năm trước), Khu vực ("Tất cả" + danh sách), nút "Tạo báo cáo" → POST rồi tới `/reports/{id}`; bên dưới danh sách báo cáo (tên dataset, kỳ, trạng thái "Đang tạo"/"Hoàn tất"/"Thất bại"). Cột phải `ReportDetail` của `reportId`.
  - `ReportDetail`: `useReport(id)` với `refetchInterval` 3000 khi `status === 'Pending'`, false khi xong. Pending → "Đang tạo báo cáo, thường mất dưới 1 phút…"; Failed → alert `error`; Completed → 7 thẻ KPI, mỗi section một `AgentChart`, `Markdown` cho `summary`, nút "Tải PDF"/"Tải Excel" (chỉ khi có `report.export`; khi lỗi thì `toast.error`). Xong thì invalidate danh sách.
  - `KpiTargetsPage`: chọn dataset + tháng (`<input type="month">`, mặc định tháng hiện tại), 4 ô số (Doanh thu, Lợi nhuận gộp, Số đơn, Số lượng bán) điền từ GET; "Lưu" → PUT các ô có giá trị khác bản đã lưu, DELETE ô bị xoá trống; toast "Đã lưu mục tiêu".

- [ ] **Step 1: Viết test:**
  - `ReportsPage.test.tsx`: `creates a report and polls until completed` (POST body `{type:'ai_summary', from, to, datasetIds:['d1']}`, region trống không gửi; GET đầu trả `Pending` rồi `Completed` → thấy "Theo danh mục" và tiêu đề "Nhận xét" từ summary); `downloads pdf` (bấm "Tải PDF" → GET `/reports/r1/download?format=pdf`, `URL.createObjectURL` được gọi); `viewer cannot create or download` (không có `report.export` → không thấy form, không thấy nút tải); `failed report shows error`.
  - `KpiTargetsPage.test.tsx`: `loads and saves changed targets` (GET trả revenue 1000 → sửa thành 2000, nhập Số đơn 50, xoá Lợi nhuận gộp đang có → đúng 2 PUT + 1 DELETE).
  - `nav.test.ts`: `report.read` thấy "Báo cáo"; `kpi.manage` thấy "Mục tiêu KPI".
- [ ] **Step 2: Chạy** `npx vitest run src/features/reports src/features/targets src/components/layout` — Expected: FAIL.
- [ ] **Step 3: Viết types, api, các trang, route, nav.**
- [ ] **Step 4: Chạy** `npm run typecheck && npm run lint && npm test` — Expected: 0 lỗi, toàn bộ PASS.
- [ ] **Step 5: Commit**
```bash
git add frontend
git commit -m "feat(frontend): AI reports page with downloads and KPI targets page"
```

---

### Task 8: Kiểm chứng thật và tài liệu

**Files:**
- Modify: `backend/PROGRESS.md` (Sprint 5 xong, P1–P7 thành các dòng quyết định mới, chi tiết Sprint 5, lệnh chạy Worker cần `Agent__*`, sửa "Bắt đầu lại ở phiên sau"), `frontend/PROGRESS.md` (FE-6), `backend/backend-web-design.md` (6.1 `reports`/`kpi_targets` theo P1/P3; 7.2 Reports/Alerts theo endpoint thật; 9 bỏ `AutoInsightConsumer`, `ReportGenerationConsumer` gọi agent), `backend/.env.example` nếu Worker cần biến mới

- [ ] **Step 1: Chạy toàn bộ** `cd backend && dotnet build -c Release && dotnet test` và `cd frontend && npm run typecheck && npm run lint && npm test && npm run build` — Expected: 0 warning, tất cả PASS; ghi số test vào PROGRESS.
- [ ] **Step 2: E2E thủ công** (tiêu chí xong): `docker compose up -d` → Identity → `docker compose --profile agent up -d --build` → Api + Worker (`dotnet run`); token PKCE tạo báo cáo cho dataset `sales.csv` năm 2025 bằng `curl` → chờ `Completed`, `result.sections` có 6 phần; tải PDF và Excel về scratchpad, mở xem (tiếng Việt, biểu đồ). Ghi rõ chế độ LLM đã dùng (`fake` nếu không có khoá).
- [ ] **Step 3: Cập nhật tài liệu** như Files.
- [ ] **Step 4: Commit**
```bash
git add backend/PROGRESS.md frontend/PROGRESS.md backend/backend-web-design.md backend/.env.example
git commit -m "docs: sprint 5 progress"
```
