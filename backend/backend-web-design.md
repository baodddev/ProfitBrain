# ProfitBrain — Thiết kế Backend Web (.NET)

> Hệ thống AI Agent Phân tích Kết quả Kinh doanh

> Phạm vi: **chỉ backend phục vụ ứng dụng web** (React SPA). Không bao gồm thiết kế nội bộ của AI Agent, chỉ mô tả cách backend tích hợp với nó.
>
> Phiên bản: 1.1 · Ngày: 2026-09-24
>
> Đã chốt: **PostgreSQL** · **OAuth 2.0 / OpenID Connect** cho xác thực · **RBAC + Permission + Resource-based** cho phân quyền.
>
> **Cập nhật 2026-10-17:** phần tích hợp AI Agent (mục 3, 6, 7.2, 7.3, 8, 10.2, 10.5, 10.8, 15, 16) đã được thay bằng [`docs/superpowers/specs/2026-10-16-agent-integration-design.md`](../docs/superpowers/specs/2026-10-16-agent-integration-design.md) (gọi tắt "spec agent"). Khi hai tài liệu khác nhau, spec agent thắng.

---

## 1. Mục tiêu & phạm vi

### 1.1 Mục tiêu
- Cung cấp REST API (và kênh realtime) cho frontend React.
- Quản lý người dùng, phân quyền, tổ chức (multi-tenant).
- Tiếp nhận dữ liệu kinh doanh (upload file Excel/CSV, kết nối nguồn dữ liệu), chuẩn hóa và lưu trữ.
- Cung cấp KPI, báo cáo, dashboard.
- Làm **cổng trung gian (BFF / Gateway)** giữa frontend và AI Agent: xác thực, kiểm soát quota, lưu lịch sử hội thoại, stream kết quả phân tích về client.

### 1.2 Ngoài phạm vi
- Logic suy luận, prompt, tool của AI Agent.
- Mobile app, ETL quy mô data warehouse lớn.

### 1.3 Yêu cầu phi chức năng

| Hạng mục | Mục tiêu |
|---|---|
| Hiệu năng | P95 API CRUD < 300ms; first token phân tích AI < 3s |
| Khả dụng | 99.5% |
| Bảo mật | OWASP ASVS L2, dữ liệu tách biệt theo tenant |
| Mở rộng | Stateless API, scale ngang |
| Quan sát | Log tập trung, tracing phân tán, metrics |

---

## 2. Công nghệ

| Thành phần | Lựa chọn | Ghi chú |
|---|---|---|
| Runtime | **.NET 10 (LTS)**, ASP.NET Core | Minimal API hoặc Controller |
| Kiến trúc | Clean Architecture + CQRS (MediatR) | |
| ORM | EF Core 10 | Dapper cho truy vấn báo cáo nặng |
| CSDL chính | **PostgreSQL 17** | Npgsql + EF Core provider, `jsonb`, partition, RLS |
| Cache | **Redis** | Cache KPI, rate limit, session hội thoại |
| Message queue | **RabbitMQ** (MassTransit) | Job xử lý file, gọi AI bất đồng bộ |
| Background job | Hangfire hoặc Quartz.NET | Báo cáo định kỳ |
| Lưu file | MinIO / Azure Blob / S3 | File upload, file báo cáo xuất |
| Realtime | **SSE** (chat AI) + polling (thông báo) | Không dùng SignalR (spec agent D4) |
| Authorization Server | **OpenIddict** + ASP.NET Core Identity | OAuth 2.0 / OIDC tự host, lưu trên PostgreSQL |
| Resource Server | `OpenIddict.Validation` (JWT) | API xác thực access token |
| Đăng nhập ngoài | Google, Microsoft (OIDC federation) | Tùy chọn, bật theo tenant |
| MFA | TOTP (Authenticator app) | Bắt buộc cho role Admin |
| Validation | FluentValidation | |
| Mapping | Mapster | |
| Resilience | Polly (qua `Microsoft.Extensions.Http.Resilience`) | Retry, circuit breaker khi gọi AI |
| Logging/Tracing | Serilog + OpenTelemetry → Seq/Grafana/Jaeger | |
| API docs | OpenAPI + Scalar/Swagger | |
| Test | xUnit, FluentAssertions, Testcontainers, NSubstitute | |
| Orchestration dev | .NET Aspire (tùy chọn) | |

---

## 3. Kiến trúc tổng thể

```mermaid
flowchart LR
    FE[React SPA] -->|Authorization Code + PKCE| AS[Authorization Server<br/>OpenIddict + Identity]
    AS --> PG
    AS -.->|federation| EXT[Google / Microsoft]
    FE -->|HTTPS REST / SSE<br/>Bearer access token| GW[Reverse Proxy<br/>Nginx / YARP]
    GW --> API[.NET Web API<br/>Resource Server]
    API -->|EF Core, role profitbrain_app| PG[(PostgreSQL + RLS)]
    API --> RD[(Redis)]
    API --> BL[(Blob Storage)]
    API -->|publish| MQ[[RabbitMQ]]
    MQ --> WK[.NET Worker<br/>xử lý nền]
    WK --> PG
    WK --> BL
    API -->|POST /chat/stream<br/>X-API-Key + scope| AG[AI Agent<br/>FastAPI + LangGraph]
    WK -->|POST /report| AG
    AG -->|SELECT trên current_sales<br/>role profitbrain_agent, chỉ đọc| PG
```

Sơ đồ theo mục 3 của spec agent.

**Luồng chính:**
0. Người dùng đăng nhập tại Authorization Server (OAuth 2.0 Authorization Code + PKCE), nhận access token + refresh token.
1. Frontend gọi API qua reverse proxy (TLS, CORS, rate limit) kèm `Authorization: Bearer <access_token>`.
2. API xử lý nghiệp vụ đồng bộ (CRUD, KPI, dashboard).
3. Tác vụ nặng (import file, sinh báo cáo) → publish message → Worker xử lý.
4. Phân tích AI: API gọi AI Agent, chuyển tiếp luồng SSE của agent về client.
5. AI Agent tự viết câu `SELECT` (text-to-SQL) và đọc thẳng view `current_sales` bằng role chỉ đọc `profitbrain_agent`, bị chặn bởi 5 lớp (spec agent mục 4).

---

## 4. Cấu trúc Solution (Clean Architecture)

```
src/
├── ProfitBrain.Identity/           # Authorization Server: OpenIddict, Identity, trang Login/MFA/Consent
│   ├── Pages/                      # Razor Pages: Login, Register, ForgotPassword, Mfa, ExternalLogin
│   ├── Endpoints/                  # /connect/authorize, /connect/token, /connect/userinfo...
│   ├── Claims/                     # Bổ sung claim tenant_id, roles, permissions vào token
│   └── Seed/                       # Đăng ký client, scope ban đầu
├── ProfitBrain.Api/                # Resource Server: endpoints, middleware
│   ├── Authorization/              # Policy, Requirement, Handler (permission, resource-based)
│   ├── Endpoints/                  # Nhóm theo module (Auth, Datasets, Kpis, Analysis...)
│   ├── Hubs/                       # AnalysisHub, NotificationHub
│   ├── Middleware/                 # Exception, TenantResolution, CorrelationId
│   └── Program.cs
├── ProfitBrain.Application/        # Use case: Commands, Queries, DTO, Validators, Interfaces
│   ├── Common/ (Behaviors: Validation, Logging, Transaction)
│   ├── Auth/
│   ├── Datasets/
│   ├── Kpis/
│   ├── Reports/
│   ├── Dashboards/
│   ├── Analysis/                   # Phiên phân tích AI
│   └── Abstractions/               # IAiAgentClient, IFileStorage, ICurrentUser...
├── ProfitBrain.Domain/             # Entity, Value Object, Domain Event, enum — không phụ thuộc gì
├── ProfitBrain.Infrastructure/     # EF Core, Redis, Blob, RabbitMQ, AiAgentClient, Identity
│   ├── Persistence/ (DbContext, Configurations, Migrations)
│   ├── AiAgent/                    # HttpClient typed + resilience
│   ├── Messaging/
│   └── Storage/
├── ProfitBrain.Worker/             # Consumer MassTransit, job Hangfire
└── ProfitBrain.Contracts/          # Message/event dùng chung giữa Api và Worker

tests/
├── ProfitBrain.UnitTests/
├── ProfitBrain.IntegrationTests/   # Testcontainers (Postgres, Redis, RabbitMQ)
└── ProfitBrain.ArchitectureTests/  # NetArchTest kiểm tra phụ thuộc giữa layer
```

**Quy tắc phụ thuộc:** `Api → Application → Domain`; `Infrastructure → Application`. Domain không tham chiếu bất kỳ project nào.

---

## 5. Các module nghiệp vụ

| Module | Trách nhiệm chính |
|---|---|
| **Identity & Tenant** | OAuth 2.0/OIDC, đăng nhập, MFA, đăng nhập ngoài, quản lý user, role, permission, tổ chức, mời thành viên |
| **Data Source / Dataset** | Upload Excel/CSV, mapping cột, validate, lưu dữ liệu chuẩn hóa; kết nối DB ngoài (tùy chọn) |
| **KPI** | Định nghĩa KPI (doanh thu, lợi nhuận gộp, biên LN, CAC, tăng trưởng MoM/YoY...), tính toán và cache |
| **Report** | Báo cáo theo kỳ, theo chiều (sản phẩm, khu vực, kênh), xuất PDF/Excel |
| **Dashboard** | Lưu cấu hình widget của người dùng |
| **Analysis (AI)** | Phiên hội thoại với AI Agent, lưu message, insight, trích dẫn dữ liệu, phản hồi (like/dislike) |
| **Alert & Notification** | Cảnh báo khi KPI vượt ngưỡng, thông báo job hoàn tất |
| **Audit** | Ghi lại hành động quan trọng (ai xem/xuất dữ liệu gì) |

---

## 6. Mô hình dữ liệu

```mermaid
erDiagram
    TENANT ||--o{ USER : has
    TENANT ||--o{ DATASET : owns
    USER }o--o{ ROLE : assigned
    DATASET ||--o{ DATASET_VERSION : versions
    DATASET_VERSION ||--o{ FACT_SALES : contains
    TENANT ||--o{ KPI_TARGET : sets
    USER ||--o{ ANALYSIS_SESSION : starts
    ANALYSIS_SESSION ||--o{ ANALYSIS_MESSAGE : contains
    TENANT ||--o{ REPORT : generates
    TENANT ||--o{ AUDIT_LOG : records
```

### 6.1 Bảng chính

**tenants**
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| name | varchar(200) | |
| plan | varchar(50) | Free / Pro / Enterprise → quyết định quota AI |
| created_at | timestamptz | |

**users** (mở rộng `IdentityUser<Guid>`, bảng `asp_net_users`)
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid FK | |
| email / normalized_email | varchar(256) unique | |
| full_name | varchar(200) | |
| password_hash | text | PBKDF2 (mặc định Identity) |
| security_stamp | text | Đổi khi đổi mật khẩu/quyền → vô hiệu token cũ |
| two_factor_enabled | boolean | |
| lockout_end, access_failed_count | | Khóa sau 5 lần sai |
| status | smallint | Active / Locked / Invited |

Các bảng Identity khác: `asp_net_roles`, `asp_net_user_roles`, `asp_net_user_logins` (Google/Microsoft), `asp_net_user_claims`, `asp_net_user_tokens` (TOTP key, recovery code).

**permissions**
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | smallint PK | |
| code | varchar(100) unique | vd. `dataset.write` |
| description | varchar(300) | |

**role_permissions** — `role_id, permission_id` (PK kép). Role gắn theo tenant: `asp_net_roles` có thêm cột `tenant_id` (null = role hệ thống).

**Bảng OpenIddict** (tạo bằng `UseOpenIddict<Guid>()` trên DbContext):
| Bảng | Nội dung |
|---|---|
| `openiddict_applications` | Client: `profitbrain-spa`, `profitbrain-worker` (`profitbrain-ai-agent` đã gỡ ở Sprint 4, spec agent D2) |
| `openiddict_scopes` | `openid`, `profile`, `email`, `offline_access`, `api`, `analysis`, `api.system` |
| `openiddict_authorizations` | Consent / phiên cấp quyền của user cho client |
| `openiddict_tokens` | Refresh token, authorization code (để thu hồi, phát hiện dùng lại) |

**datasets**
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid FK | |
| name | varchar(200) | |
| source_type | varchar(30) | Upload / Database / Api |
| schema_json | jsonb | Mapping cột → trường chuẩn |
| current_version_id | uuid | |

**dataset_versions**
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| dataset_id | uuid FK | |
| file_path | text | đường dẫn blob |
| status | smallint | Pending / Processing / Ready / Failed |
| row_count | int | |
| error_report | jsonb | lỗi validate từng dòng |
| created_by, created_at | | |

**fact_sales** (bảng dữ liệu chuẩn hóa — partition theo `tenant_id` + tháng)
| Cột | Kiểu |
|---|---|
| id | bigint PK |
| tenant_id | uuid |
| dataset_version_id | uuid |
| txn_date | date |
| product_code, product_name, category | varchar |
| region, channel, customer_segment | varchar |
| quantity | numeric(18,4) |
| revenue, cost, discount | numeric(18,2) |
| extra | jsonb |

Index: `(tenant_id, txn_date)`, `(tenant_id, product_code)`, `(tenant_id, region)`.

**current_sales** (view, Sprint 3) — dữ liệu version hiện hành của dataset chưa xoá, `security_invoker = true` nên RLS vẫn áp dụng; dùng chung cho dashboard và AI Agent (spec agent D3, mục 4.1).

**kpi_targets** (Sprint 5) — `id, tenant_id, dataset_id, kpi_code, month date, target numeric, created_by, last_alerted_on`; chỉ `revenue/gross_profit/orders/units` (PROGRESS quyết định 40–41). Bộ KPI cố định (spec agent D5), **bỏ** `kpi_definitions` và `kpi_snapshots`.

**analysis_sessions**, **analysis_messages** — xem spec agent mục 7 (bỏ `status` của session, bỏ role `tool` và `agent_run_id`).

**insights** — hoãn (spec agent D6).

**reports** (Sprint 5) — `id, tenant_id, dataset_id, type, from_date, to_date, region, status, result (jsonb), pdf_key, xlsx_key, error, created_by, created_at, completed_at` (PROGRESS quyết định 43).

**notifications** (Sprint 5) — `id, tenant_id, user_id, type, title, body, link, created_at, read_at`.

**dashboards / dashboard_widgets** — hoãn; dashboard cố định (spec agent D5).

**audit_logs** (Sprint 6) — `id, tenant_id, user_id, action, entity_type, entity_id, metadata (jsonb), created_at`; RLS. Action đầu tiên: `analysis.query` (metadata `{session_id, dataset_ids, question, sql}`). Chưa lưu IP.

> Refresh token do OpenIddict quản lý trong `openiddict_tokens` — không cần bảng `refresh_tokens` riêng.

### 6.2 Multi-tenancy
- Mô hình **shared database, shared schema** với cột `tenant_id`.
- EF Core **Global Query Filter** theo `tenant_id` lấy từ `ICurrentTenant`.
- Bổ sung **PostgreSQL Row-Level Security** cho bảng dữ liệu kinh doanh (lớp phòng thủ thứ hai, đặc biệt khi AI Agent truy vấn trực tiếp bằng role `profitbrain_agent`).

---

## 7. Thiết kế API

### 7.1 Quy ước
- Base URL: `/api/v1`
- JSON camelCase; thời gian ISO-8601 UTC.
- Phân trang: `?page=1&pageSize=20` → trả `{ items, page, pageSize, totalCount }`.
- Lọc/sắp xếp: `?from=2026-01-01&to=2026-06-30&sort=-revenue`.
- Lỗi theo chuẩn **RFC 9457 ProblemDetails**:
```json
{
  "type": "https://profitbrain/errors/validation",
  "title": "Dữ liệu không hợp lệ",
  "status": 400,
  "traceId": "00-ab12...",
  "errors": { "name": ["Tên không được để trống"] }
}
```
- Idempotency: header `Idempotency-Key` cho các POST tạo job (import, report).

### 7.2 Danh sách endpoint

**OAuth 2.0 / OIDC** (trên Authorization Server, host riêng, vd. `https://auth.profitbrain.vn`) — chi tiết ở [mục 10](#10-xác-thực--phân-quyền-oauth-20--oidc)
| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/.well-known/openid-configuration` | Discovery document |
| GET | `/.well-known/jwks` | Public key để verify JWT |
| GET | `/connect/authorize` | Bắt đầu Authorization Code + PKCE |
| POST | `/connect/token` | Đổi code / refresh token / client credentials / token exchange lấy token |
| GET | `/connect/userinfo` | Thông tin user (OIDC) |
| POST | `/connect/revoke` | Thu hồi refresh token |
| POST | `/connect/introspect` | Kiểm tra token (cho client nội bộ) |
| GET | `/connect/endsession` | Đăng xuất (RP-initiated logout) |

**Account** (trên Authorization Server)
| Method | Endpoint | Mô tả |
|---|---|---|
| POST | `/account/register` | Đăng ký qua lời mời (invite token) |
| POST | `/account/forgot-password` · `/account/reset-password` | Quên / đặt lại mật khẩu |
| POST | `/account/mfa/setup` · `/account/mfa/verify` | Bật TOTP, xác minh mã |
| GET | `/account/external/{provider}` | Đăng nhập Google / Microsoft |

**Me** (trên API)
| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/me` | Thông tin user, tenant, role, danh sách permission (frontend dùng để ẩn/hiện UI) |
| PUT | `/me/profile` | Cập nhật hồ sơ |
| GET | `/me/sessions` · DELETE `/me/sessions/{id}` | Xem / thu hồi các phiên đăng nhập |

**Users & Tenant**
| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/users` | Danh sách thành viên (Admin) |
| POST | `/users/invitations` | Mời thành viên |
| PUT | `/users/{id}/roles` | Gán vai trò |
| PUT | `/users/{id}/status` | Khóa / mở khóa (đổi `security_stamp` → token cũ hết hiệu lực) |
| GET/POST/PUT | `/roles[/{id}]` | Quản lý role tùy chỉnh của tenant và permission đi kèm |
| GET | `/permissions` | Danh sách permission của hệ thống |
| GET | `/tenant/usage` | Mức sử dụng quota AI, dung lượng |

**Datasets**
| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/datasets` | Danh sách |
| POST | `/datasets` | Tạo dataset |
| POST | `/datasets/{id}/uploads` | Upload file (multipart, ≤ 50MB) → `202 Accepted` + `versionId` |
| GET | `/datasets/{id}/versions/{versionId}` | Trạng thái xử lý, lỗi validate |
| PUT | `/datasets/{id}/schema` | Cập nhật mapping cột |
| GET | `/datasets/{id}/preview` | Xem trước 100 dòng |
| DELETE | `/datasets/{id}` | Xóa mềm |

**KPI & Phân tích số liệu**
| Method | Endpoint | Mô tả |
|---|---|---|
Đã làm ở Sprint 3. Tất cả cần `kpi.read`, đọc `current_sales`, tham số chung `datasetId, from, to` (bắt buộc, ngày bao gồm hai đầu) và `region` (tuỳ chọn). Cache Redis theo `tenant:{id}:dsv:{current_version_id}:{hash}`, TTL 1 giờ.

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/kpis/summary` | 7 KPI cố định (công thức của agent) + kỳ trước cùng độ dài |
| GET | `/metrics/timeseries?granularity=day\|month` | Doanh thu, lợi nhuận gộp, số đơn theo kỳ (`day` tối đa 1 năm) |
| GET | `/metrics/breakdown?dimension=` | Theo `category/region/channel/customer_segment/product_name`, giảm dần theo doanh thu |
| GET | `/metrics/top?dimension=product_name&limit=10` | Top N (limit 1–50) |

**Analysis (AI Agent)** — xem spec agent mục 8 (Sprint 4). Bỏ `/stream`, `/cancel`, `/insights`, `/analysis/auto-report`.

**Reports & Dashboards**
| Method | Endpoint | Mô tả |
|---|---|---|
| POST | `/reports` | `{type: "ai_summary", from, to, region?, datasetIds}` → `202 {id}` (`report.export`) |
| GET | `/reports`, `/reports/{id}` | Danh sách / trạng thái + kết quả (`report.read`) |
| GET | `/reports/{id}/download?format=pdf\|xlsx` | Stream file qua API (`report.export`), không pre-signed |

**Alerts & Notifications**
| Method | Endpoint | Mô tả |
|---|---|---|
| GET/PUT/DELETE | `/kpi-targets` | Mục tiêu KPI tháng (`kpi.read` / `kpi.manage`); job mỗi giờ cảnh báo khi chậm tiến độ |
| GET | `/notifications?unread=true` | 50 thông báo mới nhất + số chưa đọc |
| PUT | `/notifications/{id}/read` | Đánh dấu đã đọc |
| POST | `/notifications/read-all` | Đánh dấu đã đọc hết |

**Audit**

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/audit-logs?action=&page=&pageSize=` | Nhật ký của tổ chức, mới nhất trước (`audit.read`) |

**Internal Data API** — đã bỏ (spec agent D1): agent đọc thẳng Postgres bằng role chỉ đọc.

### 7.3 Realtime

Không dùng SignalR. Chat stream bằng SSE ngay trên response của `POST /analysis/sessions/{id}/messages` (spec agent D4, mục 5–6); thông báo dùng polling `GET /notifications?unread=true` mỗi 30 giây (Sprint 5).

---

## 8. Tích hợp AI Agent

Đã thay bằng spec agent mục 5 (hợp đồng `POST /chat/stream`, `POST /report`, mã lỗi) và mục 6 (luồng chat, huỷ, history, scope). Agent là service Python riêng (repo `business-analytics-agent`), stateless; backend gọi bằng `X-API-Key` trong mạng nội bộ.

---

## 9. Xử lý nền (Worker)

| Job / Consumer | Trigger | Mô tả |
|---|---|---|
| `DatasetImportConsumer` | `DatasetUploaded` | Đọc file (ClosedXML / CsvHelper, stream theo lô), validate, bulk insert (`COPY` / EFCore.BulkExtensions), cập nhật trạng thái |
| `KpiRecomputeConsumer` | `DatasetVersionReady` | Tính lại KPI snapshot, xóa cache liên quan |
| `ReportGenerationConsumer` | `ReportRequested` | Gọi AI Agent `POST /report`, sinh PDF (QuestPDF) / Excel (ClosedXML), lưu blob, gửi thông báo (thay cả `AutoInsightConsumer`) |
| `AlertScheduler` → `AlertEvaluationConsumer` | Mỗi giờ, publish theo tenant | So KPI tháng với `kpi_targets` theo tiến độ, sinh thông báo |
| `CleanupJob` | Cron hằng ngày | Xóa file tạm, token hết hạn |

- Dùng **Outbox pattern** (MassTransit EF Outbox) để đảm bảo lưu DB và publish message nhất quán.
- Consumer phải **idempotent**; retry có backoff, sau N lần đưa vào dead-letter queue.

---

## 10. Xác thực & Phân quyền (OAuth 2.0 / OIDC)

### 10.1 Các vai trò OAuth 2.0

| Vai trò OAuth | Thành phần |
|---|---|
| Resource Owner | Người dùng doanh nghiệp |
| Authorization Server | `ProfitBrain.Identity` (OpenIddict + ASP.NET Core Identity + PostgreSQL) |
| Resource Server | `ProfitBrain.Api` (API public, `aud=profitbrain-api`) |
| Client | `profitbrain-spa` (React, public client), `profitbrain-worker` (confidential) |

### 10.2 Client và grant type

| Client | Loại | Grant type | Scope | Ghi chú |
|---|---|---|---|---|
| `profitbrain-spa` | Public | Authorization Code + **PKCE (S256)**, Refresh Token | `openid profile email offline_access api analysis` | Không có client secret; redirect URI khớp chính xác |
| `profitbrain-worker` | Confidential | Client Credentials | `api.system` | Dùng cho job nền gọi API |

> Không dùng Implicit Flow và Resource Owner Password Grant (đã bị loại bỏ trong OAuth 2.1).

### 10.3 Luồng đăng nhập của React (Authorization Code + PKCE)

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant FE as React SPA
    participant AS as Authorization Server
    participant API as .NET API

    FE->>FE: Tạo code_verifier, code_challenge = SHA256(verifier), state, nonce
    FE->>AS: GET /connect/authorize?response_type=code&client_id=profitbrain-spa<br/>&code_challenge=...&scope=openid api offline_access
    AS->>U: Trang đăng nhập (mật khẩu / Google / Microsoft)
    U->>AS: Thông tin đăng nhập + mã TOTP (nếu bật MFA)
    AS-->>FE: Redirect về /callback?code=...&state=...
    FE->>AS: POST /connect/token (code + code_verifier)
    AS-->>FE: access_token (JWT, 15 phút) + refresh_token + id_token
    FE->>API: GET /api/v1/... Authorization: Bearer access_token
    API->>API: Verify chữ ký (JWKS), iss, aud, exp, scope
    API-->>FE: Dữ liệu
    Note over FE,AS: Khi access_token hết hạn → POST /connect/token grant_type=refresh_token<br/>(refresh token xoay vòng, token cũ bị thu hồi)
```

**Thư viện phía React:** `oidc-client-ts` / `react-oidc-context`; lưu access token **trong bộ nhớ** (không lưu localStorage).

**Phương án an toàn hơn — BFF (khuyến nghị cho production):** thêm lớp BFF bằng ASP.NET Core (`Duende.BFF` hoặc tự dựng với YARP) làm confidential client; token chỉ nằm phía server, trình duyệt chỉ giữ cookie `HttpOnly; Secure; SameSite=Strict`. Có thể bắt đầu bằng PKCE thuần và chuyển sang BFF sau mà không đổi Authorization Server.

### 10.4 Token

| Token | Định dạng | Thời hạn | Ghi chú |
|---|---|---|---|
| Access token | JWT, ký RS256/ES256 | 15 phút | Có thể bật mã hóa (JWE) cho Internal API |
| Refresh token | Reference (lưu `openiddict_tokens`) | 14 ngày trượt, tối đa 30 ngày | **Xoay vòng**; nếu token cũ bị dùng lại → thu hồi cả chuỗi |
| ID token | JWT | 15 phút | Chỉ để frontend hiển thị thông tin user |
| Authorization code | Reference | 60 giây | Dùng một lần |

**Claim trong access token:**
```json
{
  "iss": "https://auth.profitbrain.vn/",
  "sub": "7c1e...-user-id",
  "aud": "profitbrain-api",
  "client_id": "profitbrain-spa",
  "scope": "api analysis",
  "tenant_id": "a93f...-tenant-id",
  "role": ["Analyst"],
  "email": "user@company.vn",
  "amr": ["pwd", "otp"],
  "exp": 1790000000
}
```

> **Permission không nhét hết vào token** (tránh token phình to và quyền cũ tồn tại tới khi hết hạn). API nạp permission theo `role` từ Redis cache (TTL 5 phút, xóa khi role thay đổi).

**Khóa ký:** lưu trong Key Vault / file certificate được mount; xoay vòng định kỳ, công bố nhiều key trong JWKS để chuyển tiếp không gián đoạn.

### 10.5 AI Agent truy cập dữ liệu

Bỏ Token Exchange (spec agent D2). Agent đọc thẳng Postgres bằng role `profitbrain_agent`, được chặn bởi 5 lớp: SQL guard, scope CTE, role chỉ đọc, RLS theo tenant, thu hồi `set_config` (spec agent mục 4). Role tạo bằng `src/ProfitBrain.Infrastructure/Persistence/Sql/agent-role.sql` (Sprint 3).

### 10.6 Phân quyền (Authorization)

Kết hợp 3 lớp:

**① Scope (OAuth)** — client được phép làm gì: `api`, `analysis`, `api.system`.

**② RBAC + Permission** — người dùng được phép làm gì:

| Permission | Admin | Analyst | Viewer |
|---|:-:|:-:|:-:|
| `tenant.manage` (cấu hình tổ chức, quota) | ✅ | | |
| `user.manage` (mời, khóa, gán role) | ✅ | | |
| `dataset.read` | ✅ | ✅ | ✅ |
| `dataset.write` (upload, sửa schema, xóa) | ✅ | ✅ | |
| `kpi.read` | ✅ | ✅ | ✅ |
| `kpi.manage` (tạo KPI, ngưỡng cảnh báo) | ✅ | ✅ | |
| `analysis.use` (chat với AI Agent) | ✅ | ✅ | ✅ (giới hạn quota) |
| `report.read` | ✅ | ✅ | ✅ |
| `report.export` | ✅ | ✅ | |
| `dashboard.manage` | ✅ | ✅ | |
| `audit.read` | ✅ | | |

Tenant có thể tạo role tùy chỉnh bằng cách chọn tập permission.

**③ Resource-based** — người dùng có được thao tác **trên tài nguyên cụ thể này** không:
- Tài nguyên phải cùng `tenant_id` với user (Global Query Filter + RLS đảm bảo).
- Phiên phân tích chỉ chủ sở hữu (hoặc người được chia sẻ) xem được.
- Dataset có thể giới hạn cho nhóm người dùng (`dataset_access` — tùy chọn, giai đoạn sau).

**Cài đặt trong ASP.NET Core:**

```csharp
// Program.cs (API)
builder.Services.AddOpenIddict()
    .AddValidation(o =>
    {
        o.SetIssuer("https://auth.profitbrain.vn/");
        o.AddAudiences("profitbrain-api");
        o.UseSystemNetHttp();      // tải JWKS từ discovery
        o.UseAspNetCore();
    });

builder.Services.AddAuthentication(OpenIddictValidationAspNetCoreDefaults.AuthenticationScheme);

builder.Services.AddAuthorization(o =>
{
    o.FallbackPolicy = new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .RequireClaim("tenant_id")
        .Build();                                    // mặc định mọi endpoint yêu cầu đăng nhập
});

builder.Services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
builder.Services.AddScoped<IAuthorizationHandler, PermissionHandler>();
builder.Services.AddScoped<IAuthorizationHandler, SessionOwnerHandler>();
```

```csharp
// Permission động: [HasPermission("dataset.write")] → policy "perm:dataset.write"
public sealed class PermissionHandler(IPermissionService permissions)
    : AuthorizationHandler<PermissionRequirement>
{
    protected override async Task HandleRequirementAsync(
        AuthorizationHandlerContext ctx, PermissionRequirement req)
    {
        var roles = ctx.User.FindAll("role").Select(c => c.Value);
        var tenantId = Guid.Parse(ctx.User.FindFirstValue("tenant_id")!);

        if (await permissions.HasAsync(tenantId, roles, req.Permission))   // đọc Redis cache
            ctx.Succeed(req);
    }
}
```

```csharp
// Endpoint
app.MapPost("/api/v1/datasets/{id:guid}/uploads", UploadDataset)
   .RequireAuthorization("perm:dataset.write")
   .RequireScope("api");

// Resource-based cho phiên phân tích
var result = await authz.AuthorizeAsync(User, session, Policies.SessionOwner);
if (!result.Succeeded) return Results.Forbid();
```

**SSE:** chat dùng `fetch` + `ReadableStream` nên gửi `Authorization: Bearer` như mọi request; không cần token trên query string.

### 10.7 Tài khoản & chính sách đăng nhập

| Chính sách | Giá trị |
|---|---|
| Mật khẩu | ≥ 10 ký tự, kiểm tra danh sách mật khẩu bị lộ (HIBP k-anonymity, tùy chọn) |
| Khóa tài khoản | 5 lần sai → khóa 15 phút |
| MFA | TOTP; **bắt buộc cho Admin**, tenant có thể bắt buộc cho mọi user; kèm 10 recovery code |
| Xác minh email | Bắt buộc trước khi dùng |
| Đăng ký | Chỉ qua lời mời của Admin tenant (token mời hạn 72 giờ) |
| Đăng nhập ngoài | Google / Microsoft; liên kết tài khoản theo email đã xác minh và đúng tenant |
| Đổi mật khẩu / bị khóa / đổi role | Cập nhật `security_stamp`, thu hồi toàn bộ refresh token |
| Chống brute-force | Rate limit `/connect/token` và trang login theo IP + tài khoản |
| Cookie Authorization Server | `HttpOnly; Secure; SameSite=Lax`, chống CSRF bằng antiforgery token |

### 10.8 Các biện pháp bảo mật khác

| Khía cạnh | Biện pháp |
|---|---|
| Service-to-service | Worker lấy token qua Client Credentials; API/Worker gọi AI Agent bằng `X-API-Key`, agent chỉ mở trong mạng nội bộ |
| Dữ liệu | TLS 1.2+; mã hóa at-rest cho DB/Blob; che (mask) dữ liệu nhạy cảm trong log |
| Upload | Kiểm tra MIME + magic bytes, giới hạn kích thước, quét virus (ClamAV) nếu cần |
| Prompt injection | 5 lớp: guard, scope CTE, role chỉ đọc, RLS, thu hồi `set_config` (spec agent mục 4); agent không gọi endpoint ghi nào |
| Rate limit | `Microsoft.AspNetCore.RateLimiting`: theo user cho API chung, riêng cho `/analysis` |
| Secrets | Azure Key Vault / HashiCorp Vault / Docker secrets; không commit vào repo |
| Header | HSTS, CSP (qua reverse proxy), CORS chỉ cho domain frontend |
| Audit | Ghi lại đăng nhập, xuất báo cáo, thay đổi quyền, truy vấn dữ liệu của Agent |

---

## 11. Hiệu năng & Cache

- **Redis cache** cho `kpis/summary`, `metrics/*` với key `tenant:{id}:dsv:{current_version_id}:{hash(query)}`, TTL 1 giờ; version mới thì key tự đổi, không xoá thủ công (Sprint 3).
- **Output caching** ASP.NET Core cho endpoint đọc nhiều.
- Truy vấn báo cáo nặng dùng **Dapper** + materialized view (vd. `mv_sales_monthly`) làm mới sau mỗi lần import.
- Phân vùng (partition) `fact_sales` theo tháng; index composite theo tenant.
- `AsNoTracking()` cho query đọc; phân trang bắt buộc.
- Response compression (Brotli/Gzip).

---

## 12. Quan sát hệ thống (Observability)

- **Logging**: Serilog, structured JSON, kèm `traceId`, `tenantId`, `userId`.
- **Tracing**: OpenTelemetry cho ASP.NET Core, HttpClient, EF Core, MassTransit — trace xuyên suốt FE → API → Agent → PostgreSQL.
- **Metrics**: số request, độ trễ, lỗi; metric riêng: `ai_run_duration`, `ai_tokens_total{tenant}`, `ai_first_token_latency`, `import_rows_total`.
- **Health check**: `/health/live`, `/health/ready` (Postgres, Redis, RabbitMQ, AI Agent).
- **Cảnh báo**: tỉ lệ lỗi 5xx > 2%, P95 > ngưỡng, queue backlog tăng.

---

## 13. Triển khai

```mermaid
flowchart TB
    subgraph K8s / Docker Compose
        NG --> ID[Identity pod x 2<br/>auth.profitbrain.vn]
        ID --> PG
        NG[Nginx / Ingress] --> API1[API pod x N]
        API1 --> PG[(PostgreSQL)]
        API1 --> RD[(Redis)]
        API1 --> MQ[[RabbitMQ]]
        MQ --> WK[Worker pod x M]
        API1 --> AG[AI Agent pod]
    end
    FE[React build trên CDN] --> NG
```

- **Môi trường**: Development · Staging · Production.
- **Container**: Dockerfile multi-stage, image chiseled của .NET.
- **CI/CD** (GitHub Actions / Azure DevOps): build → test (unit + integration với Testcontainers) → quét bảo mật (dependency, SAST) → build image → migrate DB → deploy.
- **Migration**: EF Core migration bundle chạy như job riêng trước khi deploy API.
- **Cấu hình**: `appsettings.{Environment}.json` + biến môi trường; Options pattern có validate khi khởi động.

---

## 14. Chiến lược kiểm thử

| Loại | Nội dung |
|---|---|
| Unit | Domain logic, handler, validator, tính KPI |
| Integration | API + DB thật (Testcontainers), kiểm tra tenant isolation |
| Contract | Hợp đồng giữa backend và AI Agent (mock Agent server trả event stream mẫu) |
| Architecture | NetArchTest đảm bảo quy tắc phụ thuộc giữa layer |
| Load | k6: dashboard/KPI và số phiên AI đồng thời |
| Security | Test phân quyền chéo tenant, OWASP ZAP |
| Auth | Token sai `aud`/`iss`/hết hạn bị từ chối; refresh token dùng lại bị thu hồi chuỗi; mỗi permission có test cho role được phép và bị cấm; Agent token không truy cập được tenant khác |

---

## 15. Lộ trình triển khai đề xuất

| Giai đoạn | Nội dung |
|---|---|
| **Sprint 1** | Khung solution, PostgreSQL + migration, Authorization Server (OpenIddict + Identity), Authorization Code + PKCE cho React, tenant, user/role/permission, CI, logging |
| **Sprint 2** | Dataset upload + Worker import, schema mapping |
| **Sprint 3** | View `current_sales`, role agent chỉ đọc, KPI cố định, metrics API, cache theo version, dashboard cố định |
| **Sprint 4** | Chat với AI Agent: session, message, SSE chuyển tiếp, `IAiAgentClient` + Polly |
| **Sprint 5** | Báo cáo AI (`POST /report` của agent) xuất PDF/Excel, thông báo polling, `kpi_targets` + alert |
| **Sprint 6** | Hardening: quota, rate limit, audit, OpenTelemetry + `traceparent`, load test; (tuỳ chọn) MFA, đăng nhập ngoài |

Chi tiết từng sprint: spec agent mục 9.

---

## 16. Các quyết định cần chốt

1. ~~PostgreSQL hay SQL Server?~~ → **PostgreSQL** ✅
2. ~~Cơ chế xác thực?~~ → **OAuth 2.0 / OIDC, tự host bằng OpenIddict** ✅ (nếu sau này cần SSO doanh nghiệp phức tạp có thể thay bằng Keycloak mà API không đổi, vì API chỉ verify JWT chuẩn)
3. SPA dùng PKCE thuần ngay từ đầu hay triển khai BFF luôn?
4. ~~Giao thức với AI Agent?~~ → **REST + SSE** ✅ (spec agent D4)
4b. ~~AI Agent viết bằng ngôn ngữ gì?~~ → **Python** (FastAPI + LangGraph, repo `business-analytics-agent`) ✅
5. Nguồn dữ liệu: chỉ upload file hay cần kết nối trực tiếp ERP/CRM?
6. Hạ tầng: cloud (Azure/AWS) hay on-premise?
