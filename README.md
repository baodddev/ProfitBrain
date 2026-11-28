# ProfitBrain

[![backend-ci](https://github.com/baodddev/ProfitBrain/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/baodddev/ProfitBrain/actions/workflows/backend-ci.yml)

**Hệ thống AI Agent phân tích kết quả kinh doanh** cho doanh nghiệp vừa và nhỏ. Người dùng tải lên dữ liệu bán hàng
(CSV/Excel), xem dashboard KPI, đặt câu hỏi bằng tiếng Việt cho AI Agent và nhận báo cáo phân tích dạng PDF/Excel.

## Tính năng

- **Đa tổ chức (multi-tenant)**: dữ liệu mỗi tổ chức tách biệt bằng EF query filter và PostgreSQL Row-Level Security.
- **Đăng nhập OAuth 2.0 / OpenID Connect**: Authorization Server tự host (OpenIddict + ASP.NET Core Identity),
  Authorization Code + PKCE, mời thành viên bằng link.
- **Phân quyền RBAC + permission**: 11 quyền (`dataset.write`, `analysis.use`, `audit.read`…), vai trò tuỳ biến.
- **Nhập dữ liệu**: upload CSV/XLSX tới 50 MB, gợi ý ghép cột theo tên tiếng Việt/Anh, đọc ngày và số theo culture,
  báo lỗi theo từng dòng, lưu nhiều phiên bản dataset.
- **Dashboard KPI**: 7 KPI cố định (doanh thu, lợi nhuận gộp, đơn hàng…), so sánh với kỳ trước, lọc theo kỳ và khu vực.
- **Phân tích bằng AI**: chat stream qua SSE. Agent tự viết SQL (text-to-SQL) và chỉ đọc dữ liệu qua 5 lớp bảo vệ:
  SQL guard, scope CTE, role chỉ đọc, RLS và thu hồi `set_config`.
- **Báo cáo và cảnh báo**: báo cáo AI xuất PDF/Excel, mục tiêu KPI theo tháng, cảnh báo khi lệch mục tiêu, thông báo.
- **Vận hành**: quota token AI theo tổ chức, rate limit, audit log ("AI đã đọc dữ liệu gì"), OpenTelemetry + Seq.

## Kiến trúc

```mermaid
flowchart LR
    FE[React SPA] -->|OIDC + PKCE| AS[Identity<br/>OpenIddict]
    FE -->|REST / SSE<br/>Bearer token| API[Api<br/>ASP.NET Core]
    API --> PG[(PostgreSQL + RLS)]
    API --> RD[(Redis)]
    API --> S3[(S3 / RustFS)]
    API -->|Outbox| MQ[[RabbitMQ]]
    MQ --> WK[Worker<br/>import, báo cáo, cảnh báo]
    WK --> PG
    WK --> S3
    API -->|X-API-Key| AG[AI Agent<br/>Python]
    WK -->|X-API-Key| AG
    AG -->|role chỉ đọc| PG
    AS --> PG
```

AI Agent là một service Python riêng (FastAPI + LangGraph), ở repo
[`business-analytics-agent`](https://github.com/baodddev/business-analytics-agent), gắn vào thư mục `agent/` bằng git submodule.
Chi tiết thiết kế: [`backend/backend-web-design.md`](backend/backend-web-design.md) và
[`docs/architecture/agent-integration.md`](docs/architecture/agent-integration.md).

## Công nghệ

| Phần | Công nghệ |
| --- | --- |
| Backend | .NET 9, ASP.NET Core Minimal API, Clean Architecture + CQRS (MediatR), FluentValidation, EF Core + Npgsql |
| Xác thực | OpenIddict, ASP.NET Core Identity |
| Hạ tầng | PostgreSQL 17, Redis, RabbitMQ (MassTransit + Outbox), RustFS (S3), Seq, OpenTelemetry |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, TanStack Query, React Router, oidc-client-ts, Recharts |
| Kiểm thử | xUnit, Testcontainers, NetArchTest, Vitest, Testing Library, MSW, Playwright + axe, k6 |
| Triển khai | Docker (image cho Identity, Api, Worker, frontend nginx có CSP), GitHub Actions |

## Cấu trúc repo

```
backend/    Solution .NET: Domain, Application, Infrastructure, Identity, Api, Worker, Contracts + tests
agent/      AI Agent Python (git submodule): FastAPI + LangGraph, text-to-SQL có SQL guard, test pytest
frontend/   SPA React + Tailwind, unit test (Vitest) và e2e (Playwright)
loadtest/   Load test k6: 20 phiên chat AI song song
docs/       Tài liệu kiến trúc
run-all.ps1 Chạy toàn bộ môi trường dev bằng một lệnh (Windows)
```

## Chạy trên máy dev

Yêu cầu: .NET SDK 9, Node.js 24+, Docker Desktop, chứng chỉ HTTPS dev (`dotnet dev-certs https --trust`).

```powershell
git clone --recurse-submodules https://github.com/baodddev/ProfitBrain.git
# đã clone thiếu submodule: git submodule update --init (run-all.ps1 cũng tự làm bước này)
cp backend/.env.example backend/.env   # điền secret (xem backend/README.md)
.\run-all.ps1                           # container, Identity, Api, Worker, frontend
.\run-all.ps1 -NoAgent                  # bỏ AI Agent (chat và báo cáo AI sẽ trả 503)
.\run-all.ps1 -Stop                     # tắt hết, giữ dữ liệu trong volume
```

Container AI Agent được build từ thư mục `agent/` (đổi bằng `AGENT_REPO_PATH`). Mặc định agent dùng LLM giả.
Bản tải ZIP từ GitHub không kèm mã của submodule: hãy clone bằng git như trên.

| Dịch vụ | Địa chỉ |
| --- | --- |
| Ứng dụng | http://localhost:5173 (`admin@profitbrain.local`, mật khẩu = `Seed__AdminPassword` trong `backend/.env`) |
| Identity | https://localhost:5001 |
| Api | https://localhost:5002/swagger · `/scalar` |
| Seq (log, trace) | http://localhost:5380 |
| RabbitMQ | http://localhost:15672 |

Chạy từng phần, không dùng script: xem [`backend/README.md`](backend/README.md) và [`frontend/README.md`](frontend/README.md).

## Kiểm thử

```bash
cd backend && dotnet test                   # unit, integration (Testcontainers, cần Docker), architecture
cd frontend && npm test                     # Vitest
cd frontend && npm run e2e                  # Playwright + axe với backend thật
```

CI (`.github/workflows/backend-ci.yml`) build backend, quét package có lỗ hổng, kiểm tra migration khớp model và chạy
toàn bộ test.
