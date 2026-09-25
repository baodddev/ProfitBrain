# ProfitBrain Backend: Tiến độ triển khai

> File này dùng để bàn giao giữa các phiên làm việc. Đọc file này trước, sau đó đến [`backend-web-design.md`](backend-web-design.md) (thiết kế gốc) và [`README.md`](README.md) (cách chạy).
>
> Cập nhật lần cuối: 2026-09-25

## Tổng quan

| Sprint | Nội dung (theo mục 15 của thiết kế)                                                                                                               | Trạng thái                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **1**  | Khung solution, PostgreSQL + migration, Authorization Server (OpenIddict + Identity), Auth Code + PKCE, tenant, user/role/permission, CI, logging | ✅ Xong, đã kiểm chứng trên Docker (51/51 test pass, OAuth chạy thật); **chờ review** |
| **2**  | Upload dataset, Worker import, mapping schema                                                                                                     | ✅ Xong, đã kiểm chứng trên Docker (186/186 test pass, chạy thật E2E cả bằng image Worker); **chờ review** |
| 3      | KPI, metrics API, cache, dashboard                                                                                                                | ⏳ Chưa bắt đầu                                                                  |
| 4      | AI Agent: session, message, SignalR stream, Internal Data API, Client Credentials + Token Exchange                                                | ⏳ Chưa bắt đầu                                                                  |
| 5      | Report PDF/Excel, alert, notification                                                                                                             | ⏳ Chưa bắt đầu                                                                  |
| 6      | Hardening: MFA, đăng nhập Google/Microsoft, rate limit, quota, audit, load test, observability, (tùy chọn) BFF                                    | ⏳ Chưa bắt đầu                                                                  |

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
| 23  | Consumer nằm trong `Infrastructure/Datasets/Consumers`; Worker chỉ là host gọi `AddDatasetWorker()`                              | Integration test dựng Worker host thật cạnh API bằng cùng cách đăng ký                                                                                                                         |
| 24  | Blob storage dev/test dùng **RustFS** (S3-compatible, Apache 2.0) thay MinIO                                                     | Image MinIO không còn pull được (Docker Hub từ chối, quay.io 401). Code dùng API S3 chuẩn (AWSSDK.S3) nên đổi sang S3/R2 thật chỉ cần cấu hình                                               |
| 25  | Identity đăng ký `UnavailableEventPublisher` / `UnavailableBlobStorage`                                                          | MediatR quét cả assembly Application nên handler dataset cũng được đăng ký ở Identity; Identity không có bus/blob                                                                             |
| 26  | Image runtime dùng **`aspnet:9.0-noble-chiseled-extra`** (có ICU); host dừng ngay khi khởi động nếu thiếu culture `vi-VN` (`GlobalizationGuard`) | Bản chiseled thường chạy globalization-invariant → `CultureInfo("vi-VN")` ném lỗi, mọi import thất bại. Có test chặn Dockerfile quay lại bản thường |
| 27  | Chặn ghi đồng thời: unique index `ux_dataset_versions_dataset_id_busy` (1 version Pending/Analyzing/Importing mỗi dataset) + `xmin` làm concurrency token của `dataset_versions`; API trả **409** cho unique violation / `DbUpdateConcurrencyException` | Double-click upload hoặc xác nhận mapping trùng từng tạo nhiều version/nhiều lần import |
| 28  | Giá trị vượt cột (`revenue/cost/discount` ≥ 1e16, `quantity` ≥ 1e14) và ký tự NUL là **lỗi dòng**                              | Trước đó Postgres từ chối lúc INSERT → retry → "Lỗi hệ thống" thay vì báo đúng dòng/cột                                                                                                       |
| 29  | Identity bật **CORS** theo `Cors:AllowedOrigins` (dev: `http://localhost:5173`), chỉ GET/POST | SPA PKCE gọi `/connect/token`, `/connect/revoke`, discovery từ trình duyệt; trước đó chỉ API có CORS |

**Câu hỏi còn mở** (mục 16 của thiết kế): giao thức với AI Agent (REST+SSE hay gRPC), ngôn ngữ viết Agent, hạ tầng (cloud hay on-prem). Cần chốt trước Sprint 4. Đã chốt: nguồn dữ liệu Sprint 2 **chỉ upload file**.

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
| `KpiRecomputeConsumer` nghe `DatasetVersionReady`, cache metric theo version hiện hành | 3 |
| Thông báo realtime khi import xong (SignalR/notification) | 4/5 |
| Partition `fact_sales`, `CleanupJob` blob mồ côi, health check Worker, cơ chế bypass RLS cho job hệ thống | 6 |

---

## Bắt đầu lại ở phiên sau

1. Đọc file này và mục 15–16 của `backend-web-design.md`.
2. Hỏi người dùng đã review/commit Sprint 2 chưa.
3. `docker compose up -d` (postgres, redis, rabbitmq, rustfs, seq). **Chạy Identity trước**: ở Development nó migrate DB và tạo role `profitbrain_app`; Api/Worker kết nối bằng role này.
4. `dotnet build` và `dotnet test` trong `backend/`, rồi bắt đầu Sprint 3 và cập nhật file này.

## Lệnh hay dùng

```bash
cd backend
dotnet build && dotnet test
dotnet run --project src/ProfitBrain.Identity   # cần DB + .env
dotnet run --project src/ProfitBrain.Api
dotnet run --project src/ProfitBrain.Worker     # consumer import dataset
.\run-dev.ps1 -Worker                           # cả 3 host, mỗi host một cửa sổ
dotnet tool restore
dotnet ef migrations add <Tên> -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure -o Persistence/Migrations
```
