# ProfitBrain Backend: Tiến độ triển khai

> File này dùng để bàn giao giữa các phiên làm việc. Đọc file này trước, sau đó đến [`backend-web-design.md`](backend-web-design.md) (thiết kế gốc) và [`README.md`](README.md) (cách chạy).
>
> Cập nhật lần cuối: 2026-10-17. Từ Sprint 3, lộ trình theo [spec tích hợp agent](../docs/superpowers/specs/2026-10-16-agent-integration-design.md) mục 9.

## Tổng quan

| Sprint | Nội dung (theo mục 15 của thiết kế)                                                                                                               | Trạng thái                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **1**  | Khung solution, PostgreSQL + migration, Authorization Server (OpenIddict + Identity), Auth Code + PKCE, tenant, user/role/permission, CI, logging | ✅ Xong, đã kiểm chứng trên Docker (51/51 test pass, OAuth chạy thật); **chờ review** |
| **2**  | Upload dataset, Worker import, mapping schema                                                                                                     | ✅ Xong, đã kiểm chứng trên Docker (186/186 test pass, chạy thật E2E cả bằng image Worker); **chờ review** |
| **3**  | View `current_sales`, role agent chỉ đọc, KPI cố định, metrics API, cache theo version, dashboard cố định | ✅ Xong (221/221 test pass, chạy thật trên docker-compose); **chờ review** |
| **4**  | Chat với AI Agent: session, message, SSE chuyển tiếp, `IAiAgentClient` + Polly | ✅ Xong (254/254 test pass, chạy thật với agent trong docker-compose); **chờ review** |
| **5**  | Báo cáo AI (agent `/report`) PDF/Excel, thông báo polling, `kpi_targets` + alert | ✅ Xong (295/295 test pass, chạy thật với agent trong docker-compose); **chờ review** |
| **6**  | Hardening: quota, rate limit, audit, OpenTelemetry, load test; (tuỳ chọn) MFA, đăng nhập ngoài | ✅ Xong (311/311 test pass, load test 20 phiên chạy thật); MFA/đăng nhập ngoài để lại; **chờ review** |

**Cách làm đã thống nhất:** làm lần lượt từng sprint. Xong mỗi sprint thì dừng lại để người dùng review, sau đó mới sang sprint kế.

---

## Các quyết định đã chốt (khác với hoặc bổ sung cho thiết kế)

| #   | Quyết định                                                                                                                       | Lý do                                                                                                                                                                                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Dùng **.NET 9** thay cho .NET 10                                                                                                 | Máy chỉ có SDK 8/9. Khi nâng cấp: đổi `TargetFramework` trong `Directory.Build.props` và bản package trong `Directory.Packages.props`                                                         |
| 2   | OpenIddict **7.7.1**, EF Core/ASP.NET **9.0.20**, Npgsql 9.0.4                                                                   | Bản mới nhất tương thích net9. OpenIddict 7 đã có sẵn Token Exchange (dùng ở Sprint 4)                                                                                                        |
| 3   | MediatR **12.5.0**, FluentAssertions **7.2.2**                                                                                   | Bản cuối còn giấy phép Apache 2.0 (các bản sau là thương mại)                                                                                                                                 |
| 4   | Bỏ Mapster                                                                                                                       | Chưa có chỗ nào dùng; DTO được project thủ công trong query EF                                                                                                                                |
| 5   | Domain tham chiếu `Microsoft.Extensions.Identity.Stores`                                                                         | Để `User`/`Role` kế thừa `IdentityUser`/`IdentityRole`. Đây là thư viện thuần, không kéo theo ASP.NET Core hay EF Core. Architecture test vẫn chặn EF/AspNetCore.Http/OpenIddict trong Domain |
| 6   | Tên role chỉ cần duy nhất **trong phạm vi tenant**                                                                               | Đã gỡ unique index toàn cục của Identity, thay bằng index `(tenant_id, normalized_name)` với `NULLS NOT DISTINCT`                                                                             |
| 7   | Email duy nhất toàn hệ thống: 1 email thuộc đúng 1 tenant                                                                        | Đăng nhập tìm theo email trước khi biết tenant                                                                                                                                                |
| 8   | Authorization Server **không lọc tenant** (`SystemTenantContext`); API **luôn lọc** (`HttpCurrentUser`)                          | Login cần tìm user theo email                                                                                                                                                                 |
| 9   | Mỗi lần đăng nhập = một authorization _ad-hoc_ của OpenIddict = một "phiên" trong `/me/sessions`                                 | Client là first-party (consent implicit) nên không cần authorization vĩnh viễn                                                                                                                |
| 10  | Refresh token mang claim nội bộ `pb_security_stamp`, `pb_session_start` (không có destination nên không lọt vào access/id token) | Đổi security stamp thì refresh bị từ chối; phiên dài tối đa 30 ngày                                                                                                                           |
| 11  | Chỉ Admin cấp được role Admin; tenant luôn phải còn ít nhất 1 Admin hoạt động; không tự khóa được chính mình                     | Chặn leo thang đặc quyền và tránh tự khóa mất quyền quản trị (thiết kế không ghi)                                                                                                             |
| 12  | Secret chỉ nằm trong **`backend/.env`** (git ignore, mẫu ở `.env.example`)                                                       | Không hardcode trong appsettings. `DotEnv.LoadForDevelopment()` chỉ nạp khi môi trường là Development và không ghi đè biến có sẵn. docker-compose đọc cùng file này                           |
| 13  | SPA dùng **PKCE thuần** (chưa làm BFF)                                                                                           | Theo gợi ý "bắt đầu bằng PKCE, chuyển BFF sau" ở mục 10.3                                                                                                                                     |
| 14  | Refresh token **không có reuse leeway** (`SetRefreshTokenReuseLeeway(TimeSpan.Zero)`)                                           | OpenIddict mặc định cho dùng lại token cũ trong 30 giây; thiết kế 10.4 yêu cầu dùng lại là thu hồi cả chuỗi. Nếu SPA nhiều tab bị lỗi refresh đồng thời thì xử lý ở phía client (khóa refresh) |
| 15  | Postgres của docker-compose map ra cổng host **`POSTGRES_PORT` (5433)**                                                         | Máy dev có service `postgresql-x64-18` chiếm 5432. Connection string trong `.env` dùng `${POSTGRES_PORT}`                                                                                      |
| 16  | API trả **503 + `Retry-After: 30`** khi không tải được discovery/JWKS của Identity (`AuthServerUnavailableHandler`)               | Mặc định OpenIddict trả 500; đây là lỗi tạm thời của dịch vụ phụ thuộc                                                                                                                         |
| 17  | **MassTransit 8.5.10** + RabbitMQ + EF Outbox/Inbox                                                                              | Bản cuối còn Apache 2.0 (v9 thương mại), cùng lý do với MediatR/FluentAssertions                                                                                                               |
| 18  | **Tách 2 role Postgres**: ứng dụng dùng `profitbrain_app` (`NOSUPERUSER NOBYPASSRLS`, chỉ DML), migrate bằng `ConnectionStrings:PostgresAdmin` | Superuser luôn bỏ qua RLS kể cả khi `FORCE`. Dev: seeder của Identity migrate rồi tạo/cập nhật role app. Production: DBA tạo role, EF bundle chạy bằng owner |
| 19  | Chưa partition `fact_sales`                                                                                                      | Index `(tenant_id, dataset_version_id, …)` đủ cho quy mô SME; xem lại khi load test ở Sprint 6                                                                                                 |
| 20  | Đọc Excel bằng **ExcelDataReader** (stream); ClosedXML chỉ dùng trong test và để xuất Excel (Sprint 5)                           | ClosedXML nạp cả workbook vào RAM                                                                                                                                                              |
| 21  | Import: **COPY vào bảng tạm rồi `INSERT … SELECT`** sang `fact_sales`, trong transaction của outbox + savepoint                  | Postgres không cho `COPY FROM` vào bảng có RLS. File có dòng lỗi → rollback savepoint, cả version `Failed`                                                                                     |
| 22  | Upload mới khi có version `AwaitingMapping` → version đó `Failed` ("Bị thay thế bởi lần upload mới"); chỉ `Pending/Analyzing/Importing` mới `409` | Tránh người dùng bị kẹt khi không muốn map file cũ                                                                                                                                              |
| 23  | Consumer nằm trong Infrastructure (`Datasets/Consumers`, `Reports`, `Alerts`); Worker chỉ là host gọi `AddWorker()` (Sprint 5 thay `AddDatasetWorker()`) | Integration test dựng Worker host thật cạnh API bằng cùng cách đăng ký                                                                                                                         |
| 24  | Blob storage dev/test dùng **RustFS** (S3-compatible, Apache 2.0) thay MinIO                                                     | Image MinIO không còn pull được (Docker Hub từ chối, quay.io 401). Code dùng API S3 chuẩn (AWSSDK.S3) nên đổi sang S3/R2 thật chỉ cần cấu hình                                               |
| 25  | Identity đăng ký `UnavailableEventPublisher` / `UnavailableBlobStorage`                                                          | MediatR quét cả assembly Application nên handler dataset cũng được đăng ký ở Identity; Identity không có bus/blob                                                                             |
| 26  | Image runtime dùng **`aspnet:9.0-noble-chiseled-extra`** (có ICU); host dừng ngay khi khởi động nếu thiếu culture `vi-VN` (`GlobalizationGuard`) | Bản chiseled thường chạy globalization-invariant → `CultureInfo("vi-VN")` ném lỗi, mọi import thất bại. Có test chặn Dockerfile quay lại bản thường |
| 27  | Chặn ghi đồng thời: unique index `ux_dataset_versions_dataset_id_busy` (1 version Pending/Analyzing/Importing mỗi dataset) + `xmin` làm concurrency token của `dataset_versions`; API trả **409** cho unique violation / `DbUpdateConcurrencyException` | Double-click upload hoặc xác nhận mapping trùng từng tạo nhiều version/nhiều lần import |
| 28  | Giá trị vượt cột (`revenue/cost/discount` ≥ 1e16, `quantity` ≥ 1e14) và ký tự NUL là **lỗi dòng**                              | Trước đó Postgres từ chối lúc INSERT → retry → "Lỗi hệ thống" thay vì báo đúng dòng/cột                                                                                                       |
| 29  | Identity bật **CORS** theo `Cors:AllowedOrigins` (dev: `http://localhost:5173`), chỉ GET/POST | SPA PKCE gọi `/connect/token`, `/connect/revoke`, discovery từ trình duyệt; trước đó chỉ API có CORS |
| 30  | View `current_sales` có thêm cột **`tenant_id`** (ngoài 11 cột của spec) | Để EF Global Query Filter lọc được (lớp 1) như mọi entity; agent không bị ảnh hưởng vì scope CTE chỉ chọn 11 cột |
| 31  | Script role agent ở **`src/ProfitBrain.Infrastructure/Persistence/Sql/agent-role.sql`** (embedded resource), không phải `deploy/sql/` | Dockerfile chỉ `COPY src/`. Một file cho cả DBA (`psql -v agent_user=… -v agent_password=… -v app_user=…`) lẫn `DatabaseMigrator` (thay 3 biến bằng literal). Chạy lại nhiều lần được. Thiếu `ConnectionStrings:PostgresAgent` thì bỏ qua |
| 32  | Query string API analytics dùng **camelCase** (`datasetId`) | Thống nhất với các endpoint hiện có; spec ghi `dataset_id` |
| 33  | `from`/`to` **bắt buộc** cho KPI/metrics (tối đa 10 năm; theo ngày tối đa 1 năm); FE lấy mặc định từ `minDate/maxDate` của dataset | Tránh quét không giới hạn; dataset nào cũng có min/max sau import |
| 34  | Dataset của tenant khác/đã xoá → **404**; chưa có version Ready → **409** "Dataset chưa có dữ liệu sẵn sàng." | Không trả số 0 gây hiểu nhầm |
| 35  | **Không có job dọn** message `Streaming` mỗi 5 phút: message `Streaming` quá 5 phút chuyển `Failed` (`TIMEOUT`) khi mở lượt chat mới hoặc đọc tin nhắn của phiên đó | RLS `FORCE` khiến job chạy bằng role app không thấy dòng của tenant nào; người dùng thấy kết quả như nhau (phiên không bị khoá quá 5 phút) |
| 36  | Agent trong docker-compose: profile **`agent`**, cổng **`127.0.0.1:${AGENT_PORT:-8000}`** (chỉ loopback) | Ở dev API chạy trên host nên phải gọi agent qua cổng loopback; profile giữ `docker compose up -d` chạy được trên máy không có repo agent |
| 37  | Event SSE gửi FE giữ nguyên **snake_case** của agent (`message_id`, `latency_ms`); JSON REST vẫn camelCase | Backend chuyển tiếp nguyên `data`, chỉ thêm `message_id` vào `done` |
| 38  | Phiên thuộc **người tạo** (user khác cùng tenant nhận 404); endpoint analysis cần thêm scope OAuth **`analysis`** | Lịch sử chat là dữ liệu riêng của người hỏi; SPA đã được cấp scope `analysis` từ Sprint 1 |
| 39  | Chỉ **lỗi kết nối** mới retry (2 lần, 0,5 s rồi 1 s) và đếm vào circuit breaker (5 lỗi trong 30 s → ngắt 15 s); mã HTTP lỗi không retry | Chưa có byte SSE nào nên gửi lại an toàn; 4xx/5xx của agent gửi lại cũng không khác |
| 40  | `kpi_targets` có thêm **`dataset_id`** (unique `tenant, dataset, kpi_code, month`) | KPI luôn tính trên đúng 1 dataset (spec 5.1); không có dataset thì không biết so với dữ liệu nào |
| 41  | Chỉ đặt mục tiêu cho KPI cộng dồn: `revenue`, `gross_profit`, `orders`, `units`. Mức cần đạt = mục tiêu × số ngày **trọn** đã qua (`today.Day - 1`) / số ngày của tháng; ngày 1 không cảnh báo. Mỗi mục tiêu cảnh báo tối đa **1 lần/ngày** (`last_alerted_on`), gửi cho người đặt/sửa gần nhất | Tỉ lệ (biên LN, giá trị đơn) không chia theo ngày được; chiết khấu cao mới là xấu. Job chạy mỗi giờ nên cần chống lặp |
| 42  | `AlertScheduler` (Worker) mỗi giờ publish `AlertEvaluationRequested(TenantId, Today)` cho **từng tenant** thẳng qua bus (không qua outbox); consumer so KPI trong tenant đó | Giữ RLS: việc đọc dữ liệu chạy trong consumer đã gắn tenant. Trigger gửi trùng vô hại. "Hôm nay" theo giờ máy Worker |
| 43  | `reports` dùng cột riêng `dataset_id, from_date, to_date, region` (không `parameters jsonb`), 2 key file `pdf_key`, `xlsx_key`; `result jsonb` là JSON nguyên bản của agent | Kiểu rõ ràng, validate/query dễ; mỗi báo cáo có 2 file |
| 44  | Tải file báo cáo: API **stream từ blob** (`Content-Disposition: attachment`), không dùng pre-signed URL | RustFS chỉ ở mạng nội bộ/loopback; FE đã có bearer token |
| 45  | Báo cáo **dùng chung trong tenant** (`report.read` xem, `report.export` tạo + tải); thông báo của riêng từng người | Báo cáo là sản phẩm cho cả tổ chức; khác phiên chat |
| 46  | `HttpClient` của agent: timeout **2 phút** (trước 30 giây) | `/report` mất tới ~30 giây; với chat timeout chỉ tính tới lúc có header, luồng SSE vẫn theo `StreamTimeout` |
| 47  | PDF bằng **QuestPDF 2026.8.0** (`LicenseType.Community`, miễn phí khi doanh thu < 1 triệu USD), biểu đồ là **SVG tự vẽ** (`SvgChart`), font **Noto Sans** nhúng (OFL); Excel bằng ClosedXML | Không thêm thư viện vẽ biểu đồ; container Linux không có font tiếng Việt. Dùng thương mại lớn hơn ngưỡng thì phải mua giấy phép QuestPDF |
| 48  | Không có header `Idempotency-Key` cho `POST /reports` | Mỗi lần bấm là một báo cáo mới, không hại dữ liệu |
| 49  | Quota token AI là bộ đếm Redis `INCRBY` theo `tenant + ngày`, key hết hạn 48 giờ; "ngày" theo **UTC+7 cố định** | Rẻ, dùng chung giữa các pod Api. Việt Nam không có giờ mùa hè. `Retry-After` đếm tới 00:00 giờ VN |
| 50  | Quota **fail-open**: Redis lỗi thì cho chat chạy (log Warning), kết nối quota dùng `BacklogPolicy.FailFast` + timeout 500 ms để không treo mỗi lượt chat; không có Redis (dev, test) thì đếm trong bộ nhớ | Mất Redis không được làm hỏng tính năng chính. Cái giá: lúc Redis lỗi không chặn được tenant vượt hạn mức |
| 51  | Quota là hạn mức **mềm**: kiểm tra trước khi gọi agent, cộng khi nhận `done` | Không biết trước số token của một câu. Các câu đang trả lời dở vẫn được cộng nên có thể vượt một chút |
| 52  | Rate limit chat: fixed window 1 phút theo claim `sub`, `RateLimiting:ChatPerMinute` (mặc định 10), chỉ trên `POST …/messages` | Chặn spam LLM theo người, không ảnh hưởng các endpoint đọc |
| 53  | Audit `analysis.query` ghi **cùng `SaveChanges`** với câu trả lời hoàn tất; câu Failed/Cancelled không ghi | Câu trả lời hoàn tất luôn có audit. Agent chỉ gửi `sql` trong event `done` |
| 54  | `traceparent` sang agent do `AgentTraceHandler` gắn tường minh; telemetry Worker đăng ký trong `AddWorker` | Propagator mặc định của .NET nằm trong `SocketsHttpHandler`, bị bỏ qua khi thay primary handler (test); host Worker của test không chạy `Program.cs` |
| 55  | OpenTelemetry **1.19.x** (plan ghi 1.12.0) | Exporter OTLP 1.12.0 có lỗ hổng (GHSA-4625-4j76-fww9, NU1902); 1.20.0 mới ra 2 ngày |

**Câu hỏi còn mở** (mục 16 của thiết kế): hạ tầng (cloud hay on-prem). Đã chốt 2026-10-16: giao thức với agent là **REST + SSE**, agent viết bằng **Python** (spec agent). Đã chốt: nguồn dữ liệu Sprint 2 **chỉ upload file**.

---

## Sprint 1: chi tiết

### Đã làm

**Solution** (`backend/`): `ProfitBrain.sln`, `global.json` (SDK 9.0.305), `Directory.Build.props`, `Directory.Packages.props` (quản lý version tập trung), `.config/dotnet-tools.json` (dotnet-ef 9.0.20).

| Project                                         | Nội dung chính                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProfitBrain.Domain`                            | `Tenant`, `User`, `Role` (TenantId null = role hệ thống), `Invitation` (chỉ lưu hash token), `Permission`, `RolePermission`, danh mục `Permissions` (11 mã) và `SystemRoles` (Admin/Analyst/Viewer, Id cố định, ma trận quyền theo mục 10.6)                                                                                                                                                                                                                                       |
| `ProfitBrain.Application`                       | MediatR + ValidationBehavior + LoggingBehavior. Use case: `GetMe`, `UpdateProfile`, `GetMySessions`, `RevokeMySession`, `ListUsers`, `InviteUser`, `AssignUserRoles`, `SetUserStatus`, `ListRoles`/`GetRole`/`CreateRole`/`UpdateRole`, `ListPermissions`, `GetInvitation`, `AcceptInvitation`. Abstraction: `ICurrentUser`, `ITenantContext`, `IApplicationDbContext`, `IPermissionService`, `ISessionService`, `IEmailSender`                                                    |
| `ProfitBrain.Infrastructure`                    | `AppDbContext` (Identity + OpenIddict, snake_case, Global Query Filter theo tenant), migration `InitialCreate` (15 bảng), `PermissionService` (cache 5 phút qua `IDistributedCache`: Redis nếu có cấu hình, không thì bộ nhớ), `SessionService` (thu hồi authorization/token của OpenIddict), `LoggingEmailSender` (dev: ghi email ra log), `IdentitySetup` (mật khẩu ≥10 ký tự, khóa sau 5 lần sai trong 15 phút, bắt buộc xác minh email), `DotEnv`, health check Postgres/Redis |
| `ProfitBrain.Identity` (https://localhost:5001) | OpenIddict server: `/connect/authorize`, `/token`, `/userinfo`, `/endsession`, `/revoke`, `/introspect`. Grant: auth code (**chỉ S256**), refresh (xoay vòng, reference token), client credentials. Token: access 15 phút, JWT ký nhưng không mã hóa. Trang Razor: Login, Register (chỉ qua lời mời), Index. `StartupSeeder`: ở dev thì migrate DB, sau đó đăng ký scope/client, rồi tạo tenant "Demo Company" + admin                                                             |
| `ProfitBrain.Api` (https://localhost:5002)      | Xác thực JWT bằng OpenIddict Validation (issuer + audience `profitbrain-api`). Phân quyền: Fallback/Default policy yêu cầu đăng nhập và có `tenant_id`; policy động `perm:<code>` (`PermissionPolicyProvider` + `PermissionHandler`); `ScopeRequirement` (nhóm `/api/v1` yêu cầu scope `api`). ProblemDetails (RFC 9457, có `traceId`), `RequestContextLoggingMiddleware` (CorrelationId/TenantId/UserId), CORS, OpenAPI + Scalar (dev), `/health/live`, `/health/ready`           |
| `ProfitBrain.Worker`                            | Khung host + Serilog + Infrastructure; chưa có consumer nào                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ProfitBrain.Contracts`                         | Còn trống (dành cho message từ Sprint 2)                                                                                                                                                                                                                                                                                                                                                                                                                                           |

**Endpoint API (`/api/v1`):** `GET /me` · `PUT /me/profile` · `GET /me/sessions` · `DELETE /me/sessions/{id}` · `GET /users` · `POST /users/invitations` · `PUT /users/{id}/roles` · `PUT /users/{id}/status` · `GET/POST /roles` · `GET/PUT /roles/{id}` · `GET /permissions`. Mọi endpoint quản lý người dùng yêu cầu permission `user.manage`.

**Client OAuth đã seed:** `profitbrain-spa` (public, PKCE, redirect `http://localhost:5173/callback`, scope `openid profile email offline_access api analysis`), `profitbrain-worker` (client credentials, `api.system`), `profitbrain-ai-agent` (client credentials, `internal.data`; Token Exchange để Sprint 4).

**Test:**

- `UnitTests`: 31 test, pass. Gồm handler phân quyền, scope, cache permission và invalidate, use case (EF InMemory) kèm cách ly tenant, luồng lời mời, chính sách mật khẩu, các chốt chặn Admin.
- `ArchitectureTests`: 5 test, pass. Kiểm tra quy tắc phụ thuộc giữa các layer, và handler phải `internal sealed`.
- `IntegrationTests`: 15 test, **tự skip khi không có Docker**.
  - `ApiSecurityTests`: API + Postgres thật; kiểm tra 401/403, scope, cách ly tenant, ProblemDetails.
  - `OAuthFlowTests`: luồng login → PKCE → token → refresh xoay vòng (dùng lại token cũ bị từ chối), đổi security stamp làm refresh bị từ chối, PKCE `plain` bị từ chối.

**DevOps:** `docker-compose.yml` (postgres 17, redis, rabbitmq, minio, seq; credential lấy từ `.env`), `Dockerfile` cho từng host (ảnh chiseled), `.github/workflows/backend-ci.yml` (build, quét package có lỗ hổng, kiểm tra migration khớp model, test, build image).

### Đã kiểm chứng (2026-09-24, có Docker)

- `dotnet test`: **51/51 pass** (Unit 31, Architecture 5, Integration 15). Hai lỗi phát hiện khi chạy lần đầu đã sửa xong:
  - Refresh token cũ vẫn dùng lại được trong 30 giây (reuse leeway mặc định của OpenIddict) → đã tắt (quyết định #14). Test bổ sung kiểm tra token mới nhất của chuỗi cũng bị thu hồi.
  - Test "sai mật khẩu" so chuỗi tiếng Việt với HTML đã encode → decode trước khi so.
- Các bước CI chạy local: build Release, quét lỗ hổng (0 package), `has-pending-model-changes` (khớp), build image Docker cho Api/Identity/Worker. Job `docker` của CI đã sửa: tag image trước đây có chữ hoa (`profitbrain-Api`) nên Docker từ chối.
- Chạy thật với `docker compose up -d postgres redis seq`: Identity tự migrate + seed; luồng PKCE bằng curl (authorize → login → code → token) → `GET /me`, `/users`, `/roles`, `/me/sessions` đều 200. Client credentials `profitbrain-worker` lấy được token; token đó gọi `/me` bị 403 (không có tenant), token rác bị 401.
- Identity tắt → API trả 503 (quyết định #16).

### Vấn đề đã biết

- Khi Identity tắt, request đầu tiên mất ~35 giây mới trả 503, do HttpClient của OpenIddict retry nhiều lần. Có thể giảm bằng cách cấu hình resilience pipeline của `UseSystemNetHttp` (Sprint 6, observability/hardening).
- Service Windows `postgresql-x64-18` vẫn chạy ở 5432 nhưng không dùng tới.

### Để lại cho sprint sau (có chủ đích)

| Hạng mục                                                                                                                                                                                                                                             | Sprint |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| ~~RabbitMQ/MassTransit + Outbox, blob storage, import dataset, RLS~~ → xong ở Sprint 2                                                                                                                                                              | 2      |
| KPI definitions/snapshots, `/metrics/*`, cache Redis `tenant:{id}:metric:*`, dashboards                                                                                                                                                              | 3      |
| Analysis session/message, SignalR hub (+ Redis backplane), Internal Data API (`aud=profitbrain-internal`), Token Exchange, `SessionOwnerHandler` (resource-based), `IAiAgentClient` + Polly                                                          | 4      |
| Reports (QuestPDF/ClosedXML), alerts, notifications hub                                                                                                                                                                                              | 5      |
| MFA TOTP (bắt buộc cho Admin), Google/Microsoft, rate limit (`/connect/token`, login, `/analysis`), quota, audit log, OpenTelemetry, forgot/reset password, SMTP, Data Protection key ring dùng chung (khi chạy nhiều pod Identity), `/tenant/usage` | 6      |

---

## Sprint 2: chi tiết

Spec: `docs/superpowers/specs/2026-09-24-sprint2-datasets-design.md`; plan: `docs/superpowers/plans/2026-09-25-sprint2-datasets.md` (thư mục `docs/` ở gốc repo đang bị `.gitignore`).

### Đã làm

- **Domain**: `Dataset` (xóa mềm, `schema_json`), `DatasetVersion` (state machine `Pending → Analyzing → AwaitingMapping → Importing → Ready`, hoặc `Failed`), `FactSale`, danh mục 11 trường chuẩn (`txn_date`, `revenue` bắt buộc).
- **Persistence**: migration `AddDatasets` (3 bảng + RLS `ENABLE/FORCE`, policy `tenant_isolation` với `NULLIF(current_setting('app.tenant_id', true), '')::uuid`), `AddMessagingOutbox` (inbox/outbox MassTransit). `TenantConnectionInterceptor` đặt `app.tenant_id` mỗi khi mở connection. `DatabaseMigrator` migrate bằng role owner và tạo role app.
- **Messaging**: `AddMessaging()` (RabbitMQ, bus outbox, consumer outbox, retry 1s/5s/15s cấu hình được, `TenantConsumeFilter` đặt tenant từ message và áp lại RLS). `IEventPublisher` ghi message cùng `SaveChangesAsync`.
- **Blob**: `IBlobStorage` → `S3BlobStorage` (AWSSDK.S3 v4, path-style, checksum `WHEN_REQUIRED`), `BucketInitializer` (dev/test), health check `storage`.
- **Parsing** (Application, thuần): gợi ý mapping theo tên cột (bỏ dấu, từ đồng nghĩa Việt/Anh), ngày linh hoạt (`yyyy-M-d`, `yyyy/M/d`, `d/M/yyyy`… theo culture, ô ngày/serial Excel), số vi-VN (`1.234.567,5`, `1.500.000 đ`), `RowMapper` + báo cáo lỗi tối đa 1000, `FileSignature` (magic bytes, UTF-8), `HeaderRules`, `SchemaRules`.
- **Reader** (Infrastructure): CSV (CsvHelper, tự nhận `, ; tab |`, BOM), XLSX (ExcelDataReader, sheet đầu có dữ liệu, chặn zip bomb > 500MB giải nén).
- **API** (`/api/v1/datasets`): `GET /`, `POST /`, `GET /fields`, `GET/DELETE /{id}`, `PUT /{id}/schema`, `POST /{id}/uploads` (≤ 50MB, 202 + Location), `GET /{id}/versions[/{versionId}]`, `POST /{id}/versions/{versionId}/mapping`, `GET /{id}/preview`.
- **Worker**: `DatasetUploadedConsumer` (phân tích, tự import nếu mapping đã lưu khớp), `DatasetImportRequestedConsumer` (COPY → bảng tạm → INSERT, giữ 3 version Ready, publish `DatasetVersionReady`), `DatasetFaultConsumer` (hết retry → `Failed` "Lỗi hệ thống…"), `DatasetDeletedConsumer` (xóa fact_sales + blob).
- **DevOps**: docker-compose thay MinIO bằng RustFS; `.env` thêm `POSTGRES_APP_*`, `ConnectionStrings__PostgresAdmin`, `RabbitMq__*`, `STORAGE_*`, `Storage__*`.

### Đã kiểm chứng (2026-09-25)

- `dotnet test`: **186/186 pass** (Unit 136, Architecture 9, Integration 41). Integration test chạy Postgres + RabbitMQ + RustFS thật và một Worker host thật; có test RLS bằng SQL thô với role app, test redelivery không import trùng, test lỗi hạ tầng → `Failed`.
- Các bước CI chạy local: build Release 0 warning, không package lỗ hổng, migration khớp model, build 3 image Docker.
- Chạy thật (Identity + Api + Worker trên docker-compose, token PKCE thật): CSV dấu `;` + BOM + `1.500.000 đ` → gợi ý mapping đúng → Ready → preview đúng số → upload lại tự import → list có min/max date → xóa → fact_sales và blob bị dọn.
- Kestrel thật: upload 40MB → 202, 51MB → 413.
- **Image Worker** (`chiseled-extra`) chạy trong mạng docker-compose xử lý đúng file vi-VN (phân tích, import, tự import lần sau, xóa). Lần chạy này phát hiện và đã sửa: Worker ở Production thiếu package `Serilog.Formatting.Compact` (lỗi có từ Sprint 1, vì Worker chưa từng chạy bằng image).
- Review độc lập toàn nhánh: 1 Critical (image thiếu ICU) + 2 Important (dữ liệu vượt cột → lỗi hệ thống; upload/xác nhận mapping đồng thời) đã sửa, mỗi lỗi có test tái hiện (quyết định #26–28).

### Vấn đề đã biết

- 51MB bị Kestrel chặn trước khi tới handler nên body 413 là ProblemDetails mặc định ("Payload Too Large"), không có message tiếng Việt.
- Blob mồ côi (upload lên blob xong nhưng lưu DB lỗi và xóa blob cũng lỗi) chưa có job dọn (`CleanupJob`, Sprint 6).
- Worker chưa có health check / readiness riêng.
- Còn để lại từ review (minor): import chưa ghi `started_at` riêng (chỉ có lúc phân tích); tạo 2 dataset trùng tên cùng lúc giờ trả 409 nhưng unique index phân biệt hoa thường còn kiểm tra ở handler thì không; `DetectDelimiter` của CsvHelper có thể chọn `,` cho file `;` nếu tiêu đề chứa dấu phẩy; một ô tiêu đề trống ở giữa làm hỏng cả file; hậu tố "đồng" chưa được bỏ khi đọc số; mỗi query EF của API tốn thêm một round-trip `set_config`.

### Để lại cho sprint sau

| Hạng mục | Sprint |
| --- | --- |
| ~~`KpiRecomputeConsumer`~~ → bỏ: cache key chứa version hiện hành nên không cần tính lại khi có version mới | 3 |
| Thông báo khi import xong (polling `/notifications`) | 5 |
| Partition `fact_sales`, `CleanupJob` blob mồ côi, health check Worker, cơ chế bypass RLS cho job hệ thống | 6 |

---

## Sprint 3: chi tiết

Spec: `docs/superpowers/specs/2026-10-16-agent-integration-design.md` (mục 4, 4.1, 8, 9); plan: `docs/superpowers/plans/2026-10-17-sprint3-kpi-dashboard.md`.

### Đã làm

- **View `current_sales`** (migration `AddCurrentSalesView`, `security_invoker = true`): version hiện hành của dataset chưa xoá. Keyless entity `CurrentSale` + Global Query Filter.
- **Role `profitbrain_agent`** (`Persistence/Sql/agent-role.sql`): `NOSUPERUSER NOBYPASSRLS`, chỉ `SELECT` trên `current_sales, fact_sales, datasets`, `default_transaction_read_only = on`, `statement_timeout 10s`, `idle_in_transaction_session_timeout 15s`; `REVOKE set_config FROM PUBLIC` rồi `GRANT` lại cho role app. `DatabaseMigrator.MigrateAsync(admin, app, agent?)` chạy script sau khi tạo role app.
- **Application/Analytics**: `AnalyticsScope` (version hiện hành, lọc view, cache JSON trong `IDistributedCache` key `tenant:{id}:dsv:{version}:{sha256(query)}` TTL 1 giờ), `KpiMath` (7 KPI đúng công thức agent, làm tròn 2 chữ số, kỳ trước cùng độ dài), `GetKpiSummaryQuery`, `GetTimeseriesQuery` (day/month), `GetBreakdownQuery` (5 chiều, limit 1–50).
- **API**: `GET /kpis/summary`, `/metrics/timeseries`, `/metrics/breakdown`, `/metrics/top` (`kpi.read`).
- **`.env.example`**: `POSTGRES_AGENT_USER/PASSWORD`, `ConnectionStrings__PostgresAgent` (Sprint 4 dùng làm `DATABASE_URL` của agent).
- **Test**: `CurrentSalesViewTests`, `AgentRoleTests` (tenant khác 0 dòng, `set_config` 42501, ghi bị chặn, bảng khác 42501, thuộc tính role, migrator idempotent), `KpiApiTests`, `MetricsApiTests`, `KpiMathTests`, `AnalyticsCacheKeyTests`, **`AgentParityTests`**: build image từ repo agent (Testcontainers, `LLM_PROVIDER=fake`), import `sales.csv` (31.605 dòng), so 7 KPI với `POST /report` ở 3 kỳ/khu vực và breakdown danh mục, lệch < 0,01. Tự skip khi không có Docker hoặc repo agent (`PROFITBRAIN_AGENT_REPO`, mặc định repo nằm cạnh ProfitBrain).

### Đã kiểm chứng (2026-10-17)

- `dotnet build -c Release`: 0 warning. `dotnet test`: **221/221 pass** (Unit 144, Architecture 9, Integration 68). `has-pending-model-changes`: không đổi.
- Mutation check: làm lệch `discount` 0,02 → `AgentParityTests` fail 3/4 → đã hoàn lại.
- Chạy thật (docker-compose + Identity + Api + Worker, token PKCE thật qua curl): Identity migrate và tạo `profitbrain_agent` đúng `rolconfig`; `psql` bằng role agent: `SELECT set_config(...)` → `permission denied`. Upload `sales.csv` của agent → Ready; `/kpis/summary` 2024–2025: doanh thu 492.167.988.000, 31.605 đơn, biên 12,03%; breakdown kênh, top sản phẩm đúng; lần gọi thứ hai nhanh hơn (cache).

### Vấn đề đã biết

- `AgentParityTests` không chạy trên CI (CI không checkout repo agent) → chỉ chạy local. Container agent gọi Postgres qua `host.docker.internal` + `host-gateway`.
- Dashboard chưa có so sánh cùng kỳ năm trước, chỉ kỳ liền trước cùng độ dài (đúng spec).

### Để lại cho sprint sau

| Hạng mục | Sprint |
| --- | --- |
| `kpi_targets`, `AlertEvaluationJob`, báo cáo AI | 5 |

---

## Sprint 4: chi tiết

Spec: `docs/superpowers/specs/2026-10-16-agent-integration-design.md` (mục 5, 6, 7, 8, 9); plan: `docs/superpowers/plans/2026-10-17-sprint4-ai-chat.md`.

### Đã làm

- **Bảng `analysis_sessions`, `analysis_messages`** (migration `AddAnalysis`, RLS theo tenant): phiên có `dataset_ids uuid[]` (đúng 1 dataset), xoá mềm; message `Streaming → Completed | Failed | Cancelled`, `artifacts jsonb {charts, sql}`, token/latency, feedback. Unique index một phần `ux_analysis_messages_session_streaming` (`status = 0`): mỗi phiên một câu trả lời đang chạy.
- **`IAiAgentClient`** (Application) + `AiAgentClient` (Infrastructure/Agent): typed HttpClient `X-API-Key`, timeout 4 phút, `ResponseHeadersRead`, `SseReader` đọc SSE thành `AgentEvent`; resilience (`Microsoft.Extensions.Http.Resilience`) retry + circuit breaker chỉ cho lỗi kết nối; mã lỗi agent theo spec 5.3 (`400` → 500, `401` → Critical + 503, khác → 503). Health check `agent` trong `/health/ready`. Gửi `X-Request-Id` = trace id.
- **API `/api/v1/analysis`** (`analysis.use` + scope `analysis`): `POST/GET /sessions`, `DELETE /sessions/{id}`, `GET /sessions/{id}/messages`, `POST /messages/{id}/feedback`, **`POST /sessions/{id}/messages` → `text/event-stream`** (tắt buffering, flush mỗi event). Lỗi trước stream là ProblemDetails (404; 409 gửi trùng hoặc dataset chưa sẵn sàng; 503 agent không khả dụng, message `Failed` `AGENT_UNAVAILABLE`). History gửi agent: 20 message `Completed` gần nhất, mỗi nội dung ≤ 8000 ký tự. Client ngắt kết nối → `Cancelled` (ghi bằng `CancellationToken.None`).
- **docker-compose**: service `agent` (profile `agent`, build từ `AGENT_REPO_PATH`, mặc định `../../business-analytics-agent`; `DATABASE_URL` dùng role `profitbrain_agent`; `ALLOWED_TABLES=fact_sales`; `LLM_PROVIDER=${AGENT_LLM_PROVIDER:-fake}`; khoá LLM thật trong `backend/.env.agent`, đã git ignore; cổng `AGENT_PORT`).
- **Gỡ client OAuth `profitbrain-ai-agent`, scope `internal.data`, resource `profitbrain-internal`** (spec D2); seeder xoá luôn bản cũ trong DB.
- **Test**: `AnalysisMessageTests`, `SseReaderTests`, `AiAgentClientTests` (unit); `AnalysisSchemaTests`, `AnalysisSessionApiTests`, `AnalysisChatTests` (agent giả `FakeAgent` ở mức HttpMessageHandler: lưu kết quả, history, 409, huỷ, lỗi stream, agent chết, dataset đã xoá, câu hỏi rỗng/quá dài), `AgentClientTests` + `AnalysisChatTests.Chat_with_real_agent` (agent thật, LLM giả), `OAuthFlowTests.Legacy_ai_agent_client_and_scope_are_removed`.

### Đã kiểm chứng (2026-10-17)

- `dotnet build -c Release`: 0 warning. `dotnet test`: **254/254 pass** (Unit 156, Architecture 9, Integration 89). `has-pending-model-changes`: không đổi.
- Chạy thật: Identity trên DB dev gỡ client `profitbrain-ai-agent` + scope `internal.data` (log "Đã gỡ…"); `docker compose --profile agent up -d --build` (LLM giả) → `/health` ok qua role agent; Api `/health/ready` Healthy; token PKCE thật (scope `api analysis`) → tạo phiên trên dataset `sales.csv` → `curl -N` thấy `step, token, done`: 31.605 đơn, doanh thu 492.167.988.000 (khớp KPI Sprint 3); GET messages: assistant `Completed` kèm SQL.
- **Chưa** chạy với LLM thật (chưa có khoá) và **chưa** xem trang Phân tích AI bằng trình duyệt.

### Vấn đề đã biết

- Huỷ giữa chừng: agent vẫn chạy cho xong lượt LLM đang dở (spec mục 6, việc A6 phía agent).
- Event chuyển tiếp được serialize lại nên ký tự tiếng Việt thành dạng escape `\uXXXX` (JSON vẫn hợp lệ, FE đọc đúng).
- `AgentClientTests`, `Chat_with_real_agent` tự skip trên CI (không có repo agent).
- Api thiếu `Agent__BaseUrl`/`Agent__ApiKey` thì không khởi động (fail fast); `.env` cũ phải thêm 4 dòng Agent từ `.env.example`.
- Luồng SSE giới hạn `Agent:StreamTimeout` (mặc định 4 phút) → message `Failed` `TIMEOUT`; `HttpClient.Timeout` (2 phút từ Sprint 5) chỉ tính tới lúc nhận header.

### Để lại cho sprint sau

| Hạng mục | Sprint |
| --- | --- |
| Báo cáo AI (`POST /report` qua Worker), PDF/Excel, notification polling, `kpi_targets` + alert | 5 |
| Quota token theo tenant, rate limit chat, audit `analysis.query`, `traceparent` sang agent | 6 |

---

## Sprint 5: chi tiết

Spec: `docs/superpowers/specs/2026-10-16-agent-integration-design.md` (mục 5.2, 7, 8, 9); plan: `docs/superpowers/plans/2026-10-17-sprint5-reports-alerts.md`.

### Đã làm

- **`IAiAgentClient.ReportAsync`**: `POST /report` `{from, to, region, scope}`, trả nguyên JSON; cùng mapping lỗi với chat (tách `SendAsync` dùng chung).
- **Thông báo** (bảng `notifications`, RLS): `GET /notifications?unread=true` (50 cái mới nhất + `unreadCount`), `PUT /notifications/{id}/read`, `POST /notifications/read-all`. Chỉ cần đăng nhập; mỗi người chỉ thấy của mình.
- **Báo cáo AI** (bảng `reports`, RLS): `POST /reports {type: "ai_summary", from, to, region?, datasetIds}` → `202 {id}` + outbox `ReportRequested`; `GET /reports`, `GET /reports/{id}` (kèm `result` khi xong), `GET /reports/{id}/download?format=pdf|xlsx` (409 khi chưa xong). Worker: `ReportGenerationConsumer` gọi agent → `ReportPdfRenderer` (QuestPDF: 7 KPI, mỗi section biểu đồ SVG + bảng, nhận xét/đề xuất từ Markdown) + `ReportExcelRenderer` (sheet "Tổng quan" + mỗi section một sheet) → blob `tenants/{t}/reports/{id}.pdf|xlsx` → `Completed` + notification. Idempotent (giao lại khi đã xong thì bỏ qua). Hết retry (1/5/15 s) → message vào queue `report-requested_error`, `ReportFaultConsumer` chuyển `Failed` + notification.
- **Mục tiêu KPI + cảnh báo** (bảng `kpi_targets`, RLS): `GET /kpi-targets?datasetId&month` (`kpi.read`), `PUT /kpi-targets` upsert, `DELETE /kpi-targets/{id}` (`kpi.manage`). `AlertScheduler` + `AlertEvaluationConsumer` (quyết định 40–42). Tách `KpiQueries.TotalsAsync` dùng chung với KPI summary.
- `WorkerSetup.AddWorker` thay `AddDatasetWorker`: Worker giờ cần thêm `Agent__BaseUrl`, `Agent__ApiKey` (đọc từ `backend/.env` như Api).
- **Test**: unit `AiAgentClientTests` (report), `SvgChartTests`, `MarkdownLiteTests`, `AgentReportTests`, `ReportPdfRendererTests` (bật kiểm tra glyph), `ReportExcelRendererTests`, `ReportTests` (domain), `AlertRuleTests`; integration `NotificationApiTests`, `ReportTests` (tạo → file + thông báo, agent lỗi → retry 3 lần → `Failed`, giao lại không tạo lại, validate, quyền, 409/404), `KpiTargetTests` (upsert, validate, cảnh báo khi chậm/không chậm, 1 lần/ngày, scheduler), `AgentParityTests.Report_2025_has_six_sections_and_renders` (agent thật).

### Đã kiểm chứng (2026-10-17)

- `dotnet build -c Release`: 0 warning. `dotnet test`: **295/295 pass** (Unit 179, Architecture 9, Integration 107).
- Chạy thật: compose + agent (LLM giả, cổng 8001 vì 8000 đang bận) + Identity + Api + Worker; token PKCE → `POST /reports` năm 2025 trên dataset "Ban le mau" → `Completed` sau vài giây, đủ 6 section, doanh thu 259.069.714.000 / 16.701 đơn; tải PDF (4 trang, tiếng Việt và 3 loại biểu đồ hiển thị đúng) và Excel; `GET /notifications?unread=true` có "Báo cáo đã sẵn sàng". Khi xem PDF phát hiện và đã sửa: tiêu đề section rơi một mình cuối trang; thứ tự cột phụ thuộc thứ tự key JSON (jsonb sắp lại key).
- **Chưa** chạy với LLM thật (phần nhận xét đang là câu cố định của LLM giả) và **chưa** xem các trang mới bằng trình duyệt.

### Vấn đề đã biết

- Worker thiếu `Agent__BaseUrl`/`Agent__ApiKey` thì không khởi động (fail fast, giống Api).
- Image Docker của Worker (`aspnet:9.0-noble-chiseled-extra`) **chưa** được chạy thử tạo PDF: QuestPDF cần thư viện native Skia; lỗi thì đổi sang `aspnet:9.0-noble`.
- Agent trả 400 (body sai) thì báo cáo `Failed` ngay, không retry. Endpoint báo cáo không dùng consumer outbox để không giữ transaction trong lúc chờ agent; chống ghi trùng bằng `xmin` + kiểm tra `Pending`.
- Báo cáo của dataset đã xoá mềm vẫn xem/tải được (file nằm ngoài prefix dataset nên không bị dọn).
- "Hôm nay" của job cảnh báo theo giờ máy Worker, chưa có múi giờ theo tenant.

### Để lại cho sprint sau

| Hạng mục | Sprint |
| --- | --- |
| Quota token theo tenant, rate limit chat, audit `analysis.query`, `traceparent` sang agent, load test | 6 ✅ |
| Job dọn file/blob mồ côi (`CleanupJob`) | sau Sprint 6 |

---

## Sprint 6: chi tiết

Spec: `docs/superpowers/specs/2026-10-16-agent-integration-design.md` mục 9 "Sprint 6"; plan: `docs/superpowers/plans/2026-10-17-sprint6-hardening.md`.

### Đã làm

- **Quota token AI** (`ITokenQuota`: `RedisTokenQuota` / `InMemoryTokenQuota`, `QuotaDay`, `Quota:DailyTokensPerTenant` mặc định 200.000): vượt thì `POST …/messages` trả **429** "Tổ chức đã dùng hết hạn mức AI hôm nay…" kèm `Retry-After`, không lưu câu hỏi, không gọi agent. `input_tokens + output_tokens` của event `done` được cộng vào bộ đếm. Quyết định 49–51.
- **Rate limit chat** (`ChatRateLimit`, `RateLimiting:ChatPerMinute`): 429 "Bạn gửi câu hỏi quá nhanh…" kèm `Retry-After`. Quyết định 52.
- **Audit** (bảng `audit_logs`, RLS): mỗi câu trả lời hoàn tất ghi `analysis.query` với metadata `{session_id, dataset_ids, question, sql}`. `GET /audit-logs?action=&page=&pageSize=` (`audit.read`), mới nhất trước, kèm email người hỏi. Quyết định 53.
- **OpenTelemetry** (`TelemetrySetup.AddTelemetry`): Api (ASP.NET Core, HttpClient, Npgsql, MassTransit) và Worker; xuất OTLP khi có `OpenTelemetry:OtlpEndpoint` (dev: Seq `http://localhost:5341/ingest/otlp/v1/traces`). `AgentTraceHandler` gắn `traceparent` vào mọi request tới agent (chat và `/report`). Log HTTP của exporter hạ xuống Warning. Quyết định 54–55.
- **Load test** (`loadtest/`): k6 20 phiên × 3 câu, script lấy token PKCE, script đếm kết nối Postgres của agent. Xem `loadtest/README.md`.
- **Test**: unit `QuotaDayTests`; integration `QuotaTests`, `RedisTokenQuotaTests` (Redis thật + fail-open), `ChatRateLimitTests`, `AuditTests`, `TracePropagationTests`, `ReportTests` kiểm tra `traceparent` của Worker.
- **Bổ sung khi làm FE-7**: CORS expose thêm `Retry-After` (SPA đọc được thời gian chờ khi 429/503); `GET /audit-logs` sắp `created_at DESC, id DESC` để phân trang ổn định. Test `Cors_exposes_retry_after`, `Audit_logs_with_same_timestamp_are_ordered_by_id_desc` → **313/313 pass** (Integration 123).

### Đã kiểm chứng (2026-10-17)

- `dotnet build -c Release`: 0 warning. `dotnet test`: **311/311 pass** (Unit 181, Architecture 9, Integration 121).
- Load test chạy thật (compose + agent LLM giả + Identity + Api + Worker, dataset "Ban le mau"): 60/60 câu có `done`, 0% lỗi, **p95 3,61 s**, trung vị 0,51 s. Agent dùng tối đa **15** kết nối Postgres, đúng bằng pool mặc định SQLAlchemy (5 + 10), không có lỗi pool.
- Trace xuất sang Seq (OTLP trả 200); log agent có `trace=00-<trace id>-…` cho mỗi request.

### Vấn đề đã biết

- Pool kết nối của agent (15) là điểm nghẽn đầu tiên khi có trên 15 câu hỏi đồng thời: p95 cao gấp khoảng 7 lần trung vị. Cần nới pool phía agent hoặc giới hạn số câu đồng thời ở backend khi tải thật lớn hơn.
- Quota chưa tính token của `/report` (agent không trả `usage` ở `/report`); một hạn mức cho mọi tenant, chưa theo gói.
- Chưa có trang FE xem audit log.

### Để lại

| Hạng mục | Ghi chú |
| --- | --- |
| MFA, đăng nhập ngoài (Google/Microsoft) | Spec ghi là tuỳ chọn |
| Rate limit `/connect/token` và trang login ở Identity, forgot/reset password, SMTP | Thuộc Identity |
| `CleanupJob` dọn blob mồ côi, partition `fact_sales` | Load test 20 phiên chưa cho thấy cần partition |
| FE-7 (Playwright, a11y, CSP, lazy route), trang audit log | Plan riêng |

---

## Bắt đầu lại ở phiên sau

1. Đọc file này và [spec tích hợp agent](../docs/superpowers/specs/2026-10-16-agent-integration-design.md) mục 9.
2. Hỏi người dùng đã review/merge Sprint 6 chưa.
3. `docker compose up -d` (postgres, redis, rabbitmq, rustfs, seq). **Chạy Identity trước**: ở Development nó migrate DB, tạo role `profitbrain_app` và `profitbrain_agent`. Rồi `docker compose --profile agent up -d --build` nếu cần chat.
4. `dotnet build` và `dotnet test` trong `backend/`. Sprint 1–6 đã xong; việc tiếp theo nằm ở bảng "Để lại" của Sprint 6 và FE-7. Api và Worker đều cần `Agent__*` (báo cáo AI chạy ở Worker).

## Lệnh hay dùng

```bash
cd backend
dotnet build && dotnet test
dotnet run --project src/ProfitBrain.Identity   # cần DB + .env
dotnet run --project src/ProfitBrain.Api
dotnet run --project src/ProfitBrain.Worker     # consumer import dataset
docker compose --profile agent up -d --build  # AI Agent (LLM giả mặc định), sau khi Identity đã chạy một lần
.\run-dev.ps1 -Worker                           # cả 3 host, mỗi host một cửa sổ
dotnet tool restore
dotnet ef migrations add <Tên> -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure -o Persistence/Migrations
```
