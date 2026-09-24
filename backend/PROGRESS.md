# ProfitBrain Backend: Tiến độ triển khai

> File này dùng để bàn giao giữa các phiên làm việc. Đọc file này trước, sau đó đến [`backend-web-design.md`](backend-web-design.md) (thiết kế gốc) và [`README.md`](README.md) (cách chạy).
>
> Cập nhật lần cuối: 2026-09-24

## Tổng quan

| Sprint | Nội dung (theo mục 15 của thiết kế)                                                                                                               | Trạng thái                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **1**  | Khung solution, PostgreSQL + migration, Authorization Server (OpenIddict + Identity), Auth Code + PKCE, tenant, user/role/permission, CI, logging | ✅ Code xong, **chờ review**; integration test chưa chạy (xem "Chưa kiểm chứng") |
| 2      | Upload dataset, Worker import, mapping schema                                                                                                     | ⏳ Chưa bắt đầu                                                                  |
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

**Câu hỏi còn mở** (mục 16 của thiết kế): giao thức với AI Agent (REST+SSE hay gRPC), ngôn ngữ viết Agent, nguồn dữ liệu (chỉ upload file hay có ERP/CRM), hạ tầng (cloud hay on-prem). Cần chốt trước Sprint 2/4.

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

### Chưa kiểm chứng / vấn đề đã biết

- ⚠️ **15 integration test chưa từng chạy**, do máy chưa có Docker. Luồng OAuth end-to-end cũng chưa chạy thật lần nào. Việc cần làm đầu tiên ở phiên sau: chạy `dotnet test` khi đã có Docker, hoặc xem kết quả CI.
- ⚠️ Máy đang có service Windows **`postgresql-x64-18`** chạy ở cổng 5432:
  - Postgres trong docker-compose sẽ không chiếm được cổng này.
  - Server đó chưa có user `profitbrain`: API đã thử kết nối và nhận lỗi `28P01 password authentication failed`.
  - Người dùng cần chọn: dùng Postgres 18 có sẵn (tạo user và DB `profitbrain` với mật khẩu bằng `POSTGRES_PASSWORD` trong `.env`), hoặc dừng service để dùng docker-compose.
- Khi Identity server không chạy, API nhận token bất kỳ sẽ trả **500** thay vì 401, vì không tải được JWKS. Có thể map sang 503 sau.
- Đã chạy thử API: khởi động được, `/health/live` 200, ẩn danh bị 401, có header correlation id, OpenAPI liệt kê đủ endpoint. Identity server chưa chạy thử được vì cần DB.

### Để lại cho sprint sau (có chủ đích)

| Hạng mục                                                                                                                                                                                                                                             | Sprint |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| RabbitMQ/MassTransit + Outbox, MinIO, `DatasetImportConsumer`, bảng `datasets`/`dataset_versions`/`fact_sales` (partition), PostgreSQL RLS cho dữ liệu kinh doanh                                                                                    | 2      |
| KPI definitions/snapshots, `/metrics/*`, cache Redis `tenant:{id}:metric:*`, dashboards                                                                                                                                                              | 3      |
| Analysis session/message, SignalR hub (+ Redis backplane), Internal Data API (`aud=profitbrain-internal`), Token Exchange, `SessionOwnerHandler` (resource-based), `IAiAgentClient` + Polly                                                          | 4      |
| Reports (QuestPDF/ClosedXML), alerts, notifications hub                                                                                                                                                                                              | 5      |
| MFA TOTP (bắt buộc cho Admin), Google/Microsoft, rate limit (`/connect/token`, login, `/analysis`), quota, audit log, OpenTelemetry, forgot/reset password, SMTP, Data Protection key ring dùng chung (khi chạy nhiều pod Identity), `/tenant/usage` | 6      |

---

## Bắt đầu lại ở phiên sau

1. Đọc file này và mục 15–16 của `backend-web-design.md`.
2. Hỏi người dùng:
   - Đã review Sprint 1 chưa?
   - Chọn Postgres native hay Docker?
   - Có muốn commit Sprint 1 không (nên tạo nhánh trước)?
3. Chạy `dotnet build` và `dotnet test` trong `backend/`. Nếu đã có Docker, sửa các integration test bị fail (nếu có) trước khi làm tiếp.
4. Bắt đầu Sprint 2 và cập nhật file này khi xong mỗi sprint: bảng tổng quan, quyết định mới, danh sách chưa kiểm chứng.

## Lệnh hay dùng

```bash
cd backend
dotnet build && dotnet test
dotnet run --project src/ProfitBrain.Identity   # cần DB + .env
dotnet run --project src/ProfitBrain.Api
dotnet tool restore
dotnet ef migrations add <Tên> -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure -o Persistence/Migrations
```
