# ProfitBrain Backend

Backend .NET cho ProfitBrain, triển khai theo [`backend-web-design.md`](backend-web-design.md).

> Tiến độ các sprint, quyết định đã chốt và việc còn dở: xem [`PROGRESS.md`](PROGRESS.md).

**Trạng thái: Sprint 2.** Ngoài phần Sprint 1 (Authorization Server, user/role/permission, tenant, CI, logging), đã có upload dataset CSV/XLSX, mapping cột, Worker import vào `fact_sales` (MassTransit + RabbitMQ + Outbox) và PostgreSQL RLS.

## Yêu cầu

- .NET SDK 9 (đã pin trong `global.json`; nâng lên .NET 10 chỉ cần đổi `TargetFramework` và bản package)
- Docker Desktop (cho `docker-compose.yml` và integration test)
- Chứng chỉ HTTPS dev: `dotnet dev-certs https --trust`

## Chạy trên máy dev

```bash
cd backend
cp .env.example .env                           # rồi điền secret (xem mục "Secret" bên dưới)
docker compose up -d                          # postgres (cổng 5433), redis, rabbitmq, rustfs (S3), seq

dotnet run --project src/ProfitBrain.Identity  # https://localhost:5001  (chạy trước: migrate DB, tạo role app, seed)
dotnet run --project src/ProfitBrain.Api       # https://localhost:5002  (Swagger UI: /swagger, Scalar: /scalar)
dotnet run --project src/ProfitBrain.Worker    # consumer import dataset

# AI Agent (repo business-analytics-agent nằm cạnh ProfitBrain, hoặc đặt AGENT_REPO_PATH). Chạy sau khi Identity
# đã chạy một lần (để có role profitbrain_agent). Mặc định LLM giả; LLM thật: AGENT_LLM_PROVIDER=openai + .env.agent.
docker compose --profile agent up -d --build  # http://127.0.0.1:8000 (đổi bằng AGENT_PORT), chỉ mở trên loopback
```

Hoặc chạy một lệnh (Windows PowerShell): `.\run-dev.ps1` build một lần rồi mở Identity và Api, mỗi host một cửa sổ riêng.
Thêm `-Worker` để chạy cả Worker, `-Stop` để tắt hết.

Chạy **tất cả** (container + agent, Identity, Api, Worker, frontend) từ thư mục gốc repo: `.\run-all.ps1`.
`-AgentPort 8001` nếu cổng 8000 bận, `-NoAgent` để bỏ agent, `-Stop` để tắt hết (dữ liệu trong volume vẫn giữ).

Khi chạy ở môi trường Development, Authorization Server tự tạo:

| Mục | Giá trị |
|---|---|
| Tenant mẫu | `Demo Company` (plan Pro) |
| Admin | `admin@profitbrain.local` / mật khẩu = `Seed__AdminPassword` trong `.env` |
| Client SPA | `profitbrain-spa`: public, PKCE S256, redirect `http://localhost:5173/callback` |
| Client máy | `profitbrain-worker`: secret = `Clients__Worker__Secret` trong `.env` |

Log xem tại Seq: http://localhost:5380 · RabbitMQ: http://localhost:15672 · RustFS console: http://localhost:9001

### Hai role Postgres

Superuser luôn bỏ qua Row-Level Security, nên ứng dụng **không** kết nối bằng superuser:

- `ConnectionStrings__PostgresAdmin`: role owner, chỉ dùng để migrate (Identity tự migrate khi chạy Development, `dotnet ef` cũng dùng biến này).
- `ConnectionStrings__Postgres`: role ứng dụng `POSTGRES_APP_USER` (`NOSUPERUSER NOBYPASSRLS`, chỉ có quyền DML). Ở Development, Identity tạo/cập nhật role này sau khi migrate.
- `ConnectionStrings__PostgresAgent`: role chỉ đọc `POSTGRES_AGENT_USER` cho AI Agent (chỉ `SELECT` trên `current_sales`, `fact_sales`, `datasets`; read-only, timeout 10s). Ở Development, Identity chạy `src/ProfitBrain.Infrastructure/Persistence/Sql/agent-role.sql` sau khi tạo role app; thiếu biến này thì bỏ qua. Production: DBA chạy file đó bằng `psql -v agent_user=… -v agent_password=… -v app_user=…`.
- Production: DBA tạo role app với các quyền tương tự; EF bundle chạy bằng role owner.

### Secret

Không có secret nào trong `appsettings*.json`. Mọi secret nằm trong **`backend/.env`**, file này đã được git ignore. Danh sách biến xem ở `.env.example`.

- `docker compose` tự đọc `.env` để lấy credential cho Postgres, RabbitMQ, RustFS. Thiếu biến nào thì compose báo lỗi ngay.
- AI Agent: API (chat) và Worker (báo cáo AI) gọi agent bằng `Agent__BaseUrl` + `Agent__ApiKey` (= `AGENT_API_KEY` của agent; agent không có client OAuth). Khoá LLM thật (`OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL`) đặt trong `backend/.env.agent`, file này cũng bị git ignore.
- Các host .NET nạp `.env` qua DotNetEnv, **chỉ khi** `ASPNETCORE_ENVIRONMENT`/`DOTNET_ENVIRONMENT=Development`. Biến môi trường đã có sẵn không bị ghi đè.
- Tên biến theo quy ước .NET: `ConnectionStrings__Postgres` tương ứng với `ConnectionStrings:Postgres`.
- Production và staging không dùng `.env`: truyền biến môi trường cùng tên qua Key Vault/Vault/Docker secrets. `.dockerignore` đã loại `.env` khỏi image.

### Quota, rate limit, tracing (Sprint 6)

| Khoá | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `Quota:DailyTokensPerTenant` | 200000 | Token AI (input + output) mỗi tenant mỗi ngày (giờ VN); vượt thì chat trả 429. Đếm trong Redis (`ConnectionStrings:Redis`), không có Redis thì đếm trong bộ nhớ |
| `RateLimiting:ChatPerMinute` | 10 | Số câu hỏi mỗi user mỗi phút |
| `OpenTelemetry:OtlpEndpoint` | (trống) | Nơi nhận trace OTLP/HTTP. Dev: `http://localhost:5341/ingest/otlp/v1/traces` (Seq; xem ở http://localhost:5380) |

Nhật ký "AI đã đọc dữ liệu gì": `GET /api/v1/audit-logs?action=analysis.query` (quyền `audit.read`). Load test: `loadtest/README.md`.

### Cấu hình phía React (`oidc-client-ts`)

```ts
{
  authority: "https://localhost:5001/",
  client_id: "profitbrain-spa",
  redirect_uri: "http://localhost:5173/callback",
  post_logout_redirect_uri: "http://localhost:5173/",
  response_type: "code",
  scope: "openid profile email offline_access api analysis",
}
```

Gọi API với `Authorization: Bearer <access_token>`. Gọi `GET /api/v1/me` để lấy danh sách permission, dùng để ẩn/hiện UI.

## Import dữ liệu (Sprint 2)

1. `POST /api/v1/datasets` tạo dataset.
2. `POST /api/v1/datasets/{id}/uploads` (multipart `file`, `.csv` UTF-8 hoặc `.xlsx`, ≤ 50MB) → `202` + `versionId`.
3. Worker phân tích tiêu đề và 20 dòng mẫu. Theo dõi `GET /api/v1/datasets/{id}/versions/{versionId}`:
   - `AwaitingMapping`: có `detectedColumns.suggestedMapping` (gợi ý theo tên cột tiếng Việt/Anh, định dạng ngày) và `sampleRows`.
   - Mapping đã lưu của dataset khớp tiêu đề → bỏ qua bước này, import luôn.
4. `POST /api/v1/datasets/{id}/versions/{versionId}/mapping` xác nhận mapping (được lưu cho lần upload sau). Trường bắt buộc: `txn_date`, `revenue`; danh sách trường: `GET /api/v1/datasets/fields`.
5. `Ready` → `GET /api/v1/datasets/{id}/preview`. File có dòng lỗi → `Failed` + `errorReport` (dòng, cột, lý do; tối đa 1000 lỗi), version hiện hành giữ nguyên.

Mỗi lần upload là một bản **thay thế toàn bộ**; giữ dữ liệu của 3 version Ready gần nhất. Ngày đọc linh hoạt (`2026-03-05`, `2026/03/05`, `05/03/2026`, ô ngày Excel…; `dd/MM` hay `MM/dd` theo `culture`), số theo culture (`vi-VN`: `1.234.567,5`, `1.500.000 đ`).

## Cấu trúc

```
src/
  ProfitBrain.Domain          Entity: Tenant, User, Role, Invitation, Permission (+ danh mục permission/role hệ thống)
  ProfitBrain.Application     Use case CQRS (MediatR) + FluentValidation: Me, Users, Roles, Invitations, Datasets (+ parsing thuần)
  ProfitBrain.Infrastructure  EF Core/Npgsql (snake_case), tenant filter + RLS, OpenIddict stores, cache permission, MassTransit, S3, reader CSV/XLSX, consumer dataset
  ProfitBrain.Identity        Authorization Server: /connect/*, trang Login + Register (qua lời mời), seed client/scope
  ProfitBrain.Api             Resource Server: /api/v1/*, xác thực JWT, phân quyền permission + scope, ProblemDetails
  ProfitBrain.Worker          Host xử lý nền: AddDatasetWorker() (phân tích, import, dọn dataset)
  ProfitBrain.Contracts       Message dùng chung (DatasetUploaded, DatasetImportRequested, DatasetVersionReady, DatasetDeleted)
tests/
  ProfitBrain.UnitTests          Handler phân quyền, cache permission, use case, cách ly tenant (EF InMemory)
  ProfitBrain.IntegrationTests   API + Worker + Postgres/RabbitMQ/RustFS thật; OAuth PKCE; RLS; import end-to-end (Testcontainers)
  ProfitBrain.ArchitectureTests  Quy tắc phụ thuộc giữa các layer (NetArchTest)
```

## Phân quyền

Có ba lớp, theo mục 10.6 của thiết kế:

1. **Scope OAuth**: nhóm `/api/v1` yêu cầu scope `api`.
2. **RBAC + permission**: `.RequirePermission(Permissions.UserManage)` sinh ra policy `perm:user.manage`. Permission không nằm trong token. API tra theo role (claim `role`) rồi cache 5 phút; khi sửa role thì cache bị xóa.
3. **Resource / tenant**: EF Global Query Filter lọc theo claim `tenant_id`. Truy cập tài nguyên của tenant khác sẽ nhận `404`. Bảng `datasets`, `dataset_versions`, `fact_sales` có thêm **PostgreSQL RLS** (`app.tenant_id` được đặt mỗi khi mở connection; Worker lấy tenant từ message).

Khi khóa user hoặc đổi role, hệ thống đổi `security_stamp` và thu hồi mọi phiên (authorization và refresh token của OpenIddict). Access token đang dùng vẫn còn hiệu lực tối đa 15 phút.

## Lệnh thường dùng

```bash
dotnet test                                    # integration test tự skip nếu không có Docker
dotnet tool restore
dotnet ef migrations add <Tên> -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure -o Persistence/Migrations
dotnet ef migrations bundle -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure   # production: chạy bundle trước khi deploy
```

## Để lại cho các sprint sau

| Hạng mục | Sprint |
|---|---|
| Report, alert, notification | 5 |
| MFA TOTP (bắt buộc cho Admin), Google/Microsoft, rate limit `/connect/token` + login, forgot/reset password, gửi email qua SMTP, Data Protection key ring dùng chung (khi chạy Identity nhiều pod), partition `fact_sales`, dọn blob mồ côi | sau 6 |
