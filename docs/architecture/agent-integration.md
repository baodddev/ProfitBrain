# Thiết kế: Tích hợp AI Agent

> Ngày: 2026-10-16 · Áp dụng cho: `ProfitBrain/backend` (+ `ProfitBrain/frontend`) và AI Agent (thư mục `agent/`, trước đây là repo riêng `business-analytics-agent`)
>
> Tài liệu này **thay thế** các phần tương ứng trong [`backend/backend-web-design.md`](../../backend/backend-web-design.md) (mục 7.2 *Analysis* + *Internal Data API*, 7.3, 8, 10.2 client `profitbrain-ai-agent`, 10.5, 15). Phần nào không nhắc tới ở đây thì giữ nguyên.

## 1. Bối cảnh

AI Agent đã được viết xong ở repo riêng `business-analytics-agent` (Python, FastAPI + LangGraph). Agent này **khác** với giả định trong `backend-web-design.md`:

| | Thiết kế backend cũ giả định | Agent thực tế |
|---|---|---|
| Lấy dữ liệu | Gọi `POST /internal/v1/query` (metric/dimension/filter có cấu trúc), không SQL tự do | **Text-to-SQL**: LLM tự viết câu `SELECT`, agent kiểm tra bằng sqlglot rồi chạy thẳng trên DB với kết nối chỉ đọc |
| Xác thực Backend → Agent | Token Exchange (RFC 8693), `data_access_token` 5 phút | Header `X-API-Key` (shared secret) |
| Hợp đồng | `AgentRunRequest(TenantId, UserId, SessionId, Question, History, Context, DataAccessToken)` | `POST /chat`, `POST /chat/stream` (SSE), `POST /report`, `GET /health` |
| Event stream | `Step, Token, Artifact, Usage, Completed, Error` | `step, token, chart, done, error` |
| Phân tách tenant | Data API lọc theo token | Chưa có (agent mới chạy trên SQLite demo) |

Hai bên đã khớp sẵn ở điểm quan trọng nhất: **tên cột nghiệp vụ**. Bảng dữ liệu của agent có đúng 11 cột chuẩn của `fact_sales` (`txn_date, product_code, product_name, category, region, channel, customer_segment, quantity, revenue, cost, discount`). Bảng thật còn thêm `id, tenant_id, dataset_version_id, extra`, nhưng agent sẽ không bao giờ thấy các cột này (mục 4). File `data/sales.csv` do agent sinh ra có thể upload thẳng vào ProfitBrain và map cột theo kiểu 1-1.

**Quyết định (người dùng đã chốt 2026-10-16):** giữ ProfitBrain, giữ text-to-SQL. Backend được điều chỉnh để khớp với agent, không viết lại agent theo kiểu Data API.

## 2. Tóm tắt thay đổi

| # | Thay đổi | Lý do |
|---|---|---|
| D1 | **Bỏ Internal Data API** (`/internal/v1/*`). Agent đọc thẳng Postgres bằng role riêng `profitbrain_agent`, chỉ đọc | Text-to-SQL trả lời được các câu hỏi tự do (tỉ trọng, tăng trưởng, so sánh kỳ, top N có điều kiện) mà API có cấu trúc phải dự đoán trước. Rủi ro được chặn bằng 5 lớp (mục 4) |
| D2 | **Bỏ Token Exchange và client OAuth `profitbrain-ai-agent`**. Backend gọi agent bằng `X-API-Key` qua mạng nội bộ, gửi kèm `scope = {tenant_id, dataset_ids}` | Agent không còn gọi ngược về backend, nên không cần token đại diện người dùng. Backend đã kiểm tra quyền `analysis.use` và quyền sở hữu dataset trước khi gọi. Bớt được một custom grant OpenIddict |
| D3 | **View `current_sales`** dùng chung cho dashboard (Sprint 3) và agent | Một định nghĩa duy nhất cho "dữ liệu hiện hành" (version hiện tại của dataset chưa xoá), nên số trên dashboard và câu trả lời của AI luôn khớp nhau |
| D4 | **Stream bằng SSE**, backend chuyển tiếp nguyên luồng SSE của agent; bỏ `AnalysisHub` của SignalR (đã chốt 2026-10-16) | Luồng chỉ đi một chiều. Không cần Redis backplane hay job nền cho từng câu hỏi. Huỷ chỉ cần ngắt kết nối |
| D5 | Bộ KPI **cố định** (giống KPI của agent `/report`), bỏ DSL công thức KPI; dashboard **cố định**, bỏ widget tuỳ biến (đã chốt 2026-10-16) | Đủ cho đồ án, KPI dashboard trùng định nghĩa với báo cáo AI. DSL và widget kéo thả tốn nhiều công mà ít giá trị khi bảo vệ |
| D6 | Hoãn bảng `insights` | Agent chưa sinh insight có cấu trúc; câu trả lời và biểu đồ đã nằm trong `analysis_messages.artifacts` |
| D7 | Báo cáo AI tự động (Sprint 5) = Worker gọi agent `POST /report` | Agent đã có sẵn report gồm KPI cố định và nhận xét/đề xuất do LLM viết |

## 3. Kiến trúc sau thay đổi

```mermaid
flowchart LR
    FE[React SPA] -->|JWT, SSE| API[.NET API]
    API -->|EF Core, role profitbrain_app| PG[(PostgreSQL + RLS)]
    API -->|POST /chat/stream<br/>X-API-Key + scope| AG[AI Agent<br/>FastAPI + LangGraph]
    W[Worker] -->|POST /report| AG
    AG -->|SELECT trên current_sales<br/>role profitbrain_agent, chỉ đọc| PG
    AG -->|HTTPS| LLM[LLM provider]
    API --> R[(Redis)]
    API --> MQ[(RabbitMQ)] --> W
```

- Agent nằm trong mạng nội bộ của docker-compose, không mở cổng ra ngoài; chỉ API và Worker gọi được.
- Agent là **stateless**: backend lưu lịch sử hội thoại và gửi lại `history` ở mỗi lượt.

## 4. Agent truy cập dữ liệu: 5 lớp bảo vệ

Rủi ro của text-to-SQL: LLM bị prompt injection hoặc tự sinh câu nguy hiểm, như ghi/xoá dữ liệu, đọc bảng khác, đọc dữ liệu tenant khác, hay chạy câu rất nặng. Mỗi lớp dưới đây độc lập; nếu một lớp bị vượt qua thì vẫn còn lớp sau.

| Lớp | Ở đâu | Chặn được gì |
|---|---|---|
| L1. SQL guard (sqlglot) | Agent | Chỉ cho đúng 1 câu `SELECT`/`WITH`; chỉ cho bảng `fact_sales`; **chặn hàm lạ** (`set_config`, `current_setting`, `pg_*`, `dblink`, `lo_*`…) và tên bảng có schema (`public.x`); tự giới hạn tối đa 200 dòng |
| L2. Scope CTE | Agent | Agent bọc câu của LLM: `WITH fact_sales AS (SELECT … FROM current_sales WHERE dataset_id = ANY(:dataset_ids)) <câu của LLM>`. LLM chỉ "thấy" dữ liệu thuộc các dataset của phiên |
| L3. Role `profitbrain_agent` | Postgres | `NOSUPERUSER NOBYPASSRLS`, chỉ có `SELECT` trên `current_sales` và các bảng nguồn của view. Đặt `default_transaction_read_only = on` và `statement_timeout = 10s` |
| L4. RLS theo tenant | Postgres | Agent mở transaction và chạy `SET LOCAL app.tenant_id = '<uuid>'` (lệnh `SET`, không phải hàm). Policy `tenant_isolation` hiện có tự lọc `fact_sales` và `datasets` |
| L5. Thu hồi `set_config` | Postgres | `REVOKE EXECUTE ON FUNCTION pg_catalog.set_config(text, text, boolean) FROM PUBLIC;` rồi `GRANT` lại cho `profitbrain_app`. Nhờ vậy, kể cả khi L1 bị vượt qua, câu `SELECT set_config('app.tenant_id', '<tenant khác>', …)` vẫn bị Postgres từ chối |

Thứ tự thao tác mỗi truy vấn của agent:

```sql
BEGIN READ ONLY;
SET LOCAL app.tenant_id = '6f0d…';          -- uuid đã parse/validate trong Python, không ghép chuỗi tự do
WITH fact_sales AS (
  SELECT txn_date, product_code, product_name, category, region, channel,
         customer_segment, quantity, revenue, cost, discount
  FROM current_sales WHERE dataset_id = ANY(:dataset_ids)
)
SELECT region, SUM(revenue) AS revenue FROM fact_sales GROUP BY region LIMIT 200;   -- câu của LLM sau guard
COMMIT;
```

`SET LOCAL` tự hết hiệu lực khi transaction kết thúc, nên dùng connection pool vẫn an toàn.

### 4.1 Migration phía backend

```sql
-- View dữ liệu hiện hành, dùng chung cho dashboard (EF keyless entity) và agent.
CREATE VIEW current_sales WITH (security_invoker = true) AS
SELECT d.id AS dataset_id, f.txn_date, f.product_code, f.product_name, f.category, f.region,
       f.channel, f.customer_segment, f.quantity, f.revenue, f.cost, f.discount
FROM fact_sales f
JOIN datasets d ON d.current_version_id = f.dataset_version_id AND d.deleted_at IS NULL;
```

- `security_invoker = true`: view chạy với quyền của người gọi, nên RLS của `fact_sales` và `datasets` vẫn áp dụng. Thiếu tuỳ chọn này thì view chạy bằng quyền của owner.
- Tách làm hai chỗ:
  - **View** là một EF migration bình thường, vì owner tạo được view.
  - **Role, quyền và `REVOKE`** cần superuser, và phải chạy **sau** migration (lúc đó view đã tồn tại) và sau khi đã có role app. Đặt nội dung này trong một script SQL duy nhất `backend/deploy/sql/agent-role.sql`, dùng các biến `:agent_user`, `:agent_password`, `:app_user`.
  - Môi trường dev/test: `DatabaseMigrator` chạy script này ngay sau `EnsureAppRoleAsync`. Tên role app lấy từ connection string, tên DB dùng `current_database()`, không viết cứng.
  - Production: DBA chạy script này, giống cách tạo role app. Phạm vi đồ án chỉ cần docker-compose.
  ```sql
  CREATE ROLE :agent_user WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'agent_password';
  GRANT CONNECT ON DATABASE <current_database()> TO :agent_user;
  GRANT USAGE ON SCHEMA public TO :agent_user;
  GRANT SELECT ON current_sales, fact_sales, datasets TO :agent_user;
  ALTER ROLE :agent_user SET default_transaction_read_only = on;
  ALTER ROLE :agent_user SET statement_timeout = '10s';
  ALTER ROLE :agent_user SET idle_in_transaction_session_timeout = '15s';
  REVOKE EXECUTE ON FUNCTION pg_catalog.set_config(text, text, boolean) FROM PUBLIC;
  GRANT  EXECUTE ON FUNCTION pg_catalog.set_config(text, text, boolean) TO :app_user;
  ```
- `ALTER DEFAULT PRIVILEGES` hiện tại chỉ cấp cho role app, nên bảng mới tạo sau này **không** tự động lộ ra cho agent.
- Kiểm tra lại `TenantConnectionInterceptor` (đang gọi `set_config`) vẫn chạy được sau khi `REVOKE`. Test tích hợp hiện có của Sprint 1–2 sẽ phát hiện nếu nó hỏng.

## 5. Hợp đồng Backend ↔ Agent

Mọi request (trừ `/health`) đều cần header `X-API-Key: <AGENT_API_KEY>`. Lỗi luôn có dạng `{"error": {"code", "message"}}`.

### 5.1 `POST /chat/stream` (dùng cho chat), `POST /chat` (cùng body, trả JSON một lần)

```json
{
  "message": "Doanh thu Miền Trung tháng 10/2025 giảm bao nhiêu so với tháng 9?",
  "history": [{"role": "user", "content": "…"}, {"role": "assistant", "content": "…"}],
  "scope": {"tenant_id": "6f0d…", "dataset_ids": ["a1b2…"]}
}
```

| Trường | Ràng buộc (agent trả `400 INVALID_INPUT` nếu sai) |
|---|---|
| `message` | 1–2000 ký tự |
| `history` | ≤ 50 phần tử, `role` ∈ {`user`, `assistant`}, `content` ≤ 8000 ký tự. Agent chỉ dùng 20 message gần nhất. **Backend phải tự cắt cho đúng giới hạn trước khi gửi** |
| `scope` | **Mới.** Bắt buộc khi agent chạy trên Postgres. `tenant_id` là uuid; `dataset_ids` hiện chỉ cho **đúng 1 uuid**. Lý do: gộp nhiều dataset có dữ liệu trùng sẽ cộng hai lần mà agent không phân biệt được; dashboard cũng lọc theo 1 dataset. Hợp đồng vẫn để dạng mảng để sau này mở rộng |

Response của `/chat/stream` là SSE:

| event | data | Backend xử lý |
|---|---|---|
| `step` | `{"tool": "run_sql" \| "make_chart", "sql": "…"}` | Chuyển tiếp cho FE (FE hiện "Đang truy vấn…") |
| `token` | `{"text": "…"}` | Chuyển tiếp cho FE. ⚠️ Có thể gồm cả chữ LLM viết **trước** khi gọi tool, nên khi nhận `done` FE phải thay toàn bộ nội dung bằng `done.answer` |
| `chart` | `{"type": "bar"\|"line"\|"pie", "title", "x", "y", "data": [...]}` | Chuyển tiếp cho FE |
| `done` | `{"answer", "charts", "sql", "usage": {"steps", "latency_ms", "input_tokens", "output_tokens"}}` | Lưu assistant message (mục 6), rồi gửi `done` kèm `message_id` |
| `error` | `{"code", "message"}` | Lưu message với trạng thái `Failed`, rồi chuyển tiếp |

Agent tự dừng sau khoảng 90 giây cộng thêm 1 lượt gọi LLM, hoặc sau 8 bước, và vẫn trả `done` kèm câu xin lỗi. HttpClient của backend nên đặt timeout 4 phút.

### 5.2 `POST /report`

```json
{"from": "2025-01-01", "to": "2025-12-31", "region": null, "scope": {"tenant_id": "…", "dataset_ids": ["…"]}}
```
→ `{"period", "kpis": {revenue, gross_profit, gross_margin_pct, orders, units, discount, avg_order_value}, "sections": [{title, table, chart}], "summary": "## Nhận xét … ## Đề xuất …"}`. Mất khoảng 5–30 giây vì có 1 lượt gọi LLM.

### 5.3 Mã lỗi agent → hành vi backend

| Agent | Backend |
|---|---|
| `400 INVALID_INPUT` | Lỗi lập trình phía backend: log `Error`, trả `500` cho FE |
| `401 UNAUTHORIZED` | Sai cấu hình `AGENT_API_KEY`: log `Critical`, trả `503` |
| `502 LLM_ERROR`, `503 DB_ERROR`, SSE `error` (code `LLM_ERROR` / `DB_ERROR` / `INTERNAL_ERROR`) | Message chuyển sang `Failed`, FE hiện nút "Thử lại" |
| Mã HTTP khác (agent trả `HTTP_ERROR`, ví dụ `404`) | Lỗi cấu hình URL: log `Error`, trả `503` |
| Không kết nối được | Polly: retry 2 lần **chỉ trước khi stream bắt đầu**, circuit breaker sau 5 lỗi liên tiếp; `/health/ready` báo agent `Unhealthy` |

## 6. Luồng chat

```mermaid
sequenceDiagram
    participant FE as React
    participant API as .NET API
    participant DB as PostgreSQL
    participant AG as AI Agent

    FE->>API: POST /analysis/sessions/{id}/messages {content} (fetch, đọc SSE)
    API->>API: Quyền analysis.use, session thuộc user, quota (Sprint 6)
    API->>DB: INSERT user message + assistant message (status=Streaming)
    API->>AG: POST /chat/stream {message, history, scope}
    loop
        AG->>DB: SELECT (role agent, SET LOCAL tenant, scope CTE)
        AG-->>API: step / token / chart
        API-->>FE: chuyển tiếp từng event
    end
    AG-->>API: done
    API->>DB: UPDATE assistant message (content, artifacts, tokens, latency, status=Completed)
    API-->>FE: done {message_id, answer, charts, usage}
```

- **Một lượt chạy mỗi session**: unique index một phần trên `analysis_messages(session_id) WHERE status = 'Streaming'`. Gửi trùng thì trả `409`, cùng cách đã làm với `dataset_versions`.
- **Huỷ**: FE gọi `AbortController.abort()` → `HttpContext.RequestAborted` → huỷ HttpClient → message chuyển sang `Cancelled`. Phía agent, generator SSE chạy trong threadpool chỉ nhận ra kết nối đã đóng ở lần `yield` kế tiếp, nên lượt gọi LLM đang chạy dở vẫn chạy cho xong (tốn token của lượt đó). Agent bảo đảm không có lượt LLM **mới** nào bắt đầu sau khi huỷ. Bỏ endpoint `/cancel` riêng.
- **Mất kết nối giữa chừng / API restart**: job dọn dẹp chạy mỗi 5 phút, đổi message `Streaming` quá 5 phút thành `Failed`.
- **History gửi agent**: 10 lượt gần nhất của session (chỉ lấy message `Completed`); với assistant chỉ lấy `content` (= `answer`), không gửi SQL hay chart; cắt mỗi nội dung ≤ 8000 ký tự.
- **scope**: lấy `tenant_id` từ `ICurrentUser`, `dataset_ids` từ `analysis_sessions.dataset_ids`. Kiểm tra lại ngay trước khi gọi agent rằng các dataset vẫn tồn tại, thuộc tenant và có `current_version_id`; nếu không thì trả `409` "Dataset chưa sẵn sàng".
- Nếu người dùng upload version mới giữa chừng phiên, các câu hỏi sau tự động dùng version mới vì `current_sales` luôn trỏ tới version hiện tại.

## 7. Thay đổi mô hình dữ liệu

**`analysis_sessions`**: `id, tenant_id, user_id, title, dataset_ids uuid[], created_at, last_activity_at, deleted_at`. Bỏ `status`. RLS theo tenant.

**`analysis_messages`**

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid | RLS |
| session_id | uuid FK | |
| role | varchar(20) | `user` / `assistant` (bỏ `tool`) |
| content | text | Với assistant: `done.answer` (Markdown) |
| artifacts | jsonb | `{"charts": [...], "sql": [...]}` |
| status | smallint | `Streaming, Completed, Failed, Cancelled` |
| error_code | varchar(50) null | |
| token_input, token_output | int | từ `done.usage`, dùng cho quota |
| latency_ms | int | |
| feedback | smallint null | 1 / -1 |
| created_at, completed_at | timestamptz | |

Bỏ cột `agent_run_id` (agent không có run id; trace dùng `traceparent`, xem Sprint 6). Hoãn bảng `insights`. Bỏ `kpi_definitions` và `kpi_snapshots` (D5); thêm `kpi_targets(id, tenant_id, kpi_code, month date, target numeric)` cho alert ở Sprint 5. `dashboards`/`dashboard_widgets`: hoãn.

## 8. Thay đổi API (public, `/api/v1`)

**Analysis**

| Method | Endpoint | Ghi chú |
|---|---|---|
| POST | `/analysis/sessions` | `{title?, dataset_ids}` |
| GET | `/analysis/sessions` | Phân trang |
| DELETE | `/analysis/sessions/{id}` | Xoá mềm |
| GET | `/analysis/sessions/{id}/messages` | |
| POST | `/analysis/sessions/{id}/messages` | `{content}` → **response là `text/event-stream`**: `step, token, chart, done{message_id,…}, error` |
| POST | `/analysis/messages/{id}/feedback` | `{value: 1\|-1}` |

Bỏ: `GET /analysis/sessions/{id}/stream`, `POST /analysis/messages/{id}/cancel`, `GET /insights`, toàn bộ `/internal/v1/*`, SignalR `/hubs/analysis`.

**KPI & metrics (Sprint 3)**: `GET /kpis/summary?from&to&dataset_id&region` (7 KPI kèm so sánh với kỳ trước cùng độ dài), `GET /metrics/timeseries`, `/metrics/breakdown`, `/metrics/top`. Tất cả đọc từ `current_sales`. Bỏ `GET/POST /kpis` (định nghĩa KPI).

**Reports (Sprint 5)**: `POST /reports {type: "ai_summary", from, to, region?, dataset_ids}` → `202 {id}`; `GET /reports/{id}`; `GET /reports/{id}/download?format=pdf|xlsx`. Bỏ `POST /analysis/auto-report` vì đã gộp vào đây.

## 9. Đánh đổi

- **Text-to-SQL thay vì Data API có cấu trúc**: được câu hỏi tự do và ít code backend hơn; đổi lại phải dựa vào nhiều lớp phòng thủ. Mỗi lớp có test chứng minh, và L4 + L5 vẫn giữ được ranh giới tenant kể cả khi LLM bị điều khiển hoàn toàn.
- **Shared secret thay vì Token Exchange**: đơn giản hơn nhiều; đổi lại backend là bên duy nhất quyết định `scope`. Nếu lộ `AGENT_API_KEY` thì đọc được mọi tenant, nhưng agent không mở ra Internet và key chỉ nằm trong `.env` của server.
- **SSE chuyển tiếp thay vì SignalR**: không cần Redis backplane, huỷ đơn giản; đổi lại reload trang giữa chừng sẽ mất phần đang stream (câu trả lời vẫn được lưu khi `done`, xem lại được qua lịch sử).
- **KPI tính 2 nơi** (backend dashboard và agent report): cùng đọc `current_sales` và cùng công thức, có test so khớp (`AgentParityTests`).
