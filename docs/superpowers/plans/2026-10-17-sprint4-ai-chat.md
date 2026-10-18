# Sprint 4: Chat với AI Agent — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người dùng chat với AI Agent trên một dataset: backend lưu phiên/tin nhắn, gọi agent `POST /chat/stream` bằng `X-API-Key` + `scope`, chuyển tiếp SSE cho FE; FE có trang Phân tích với stream, biểu đồ, xem SQL, huỷ, like/dislike.

**Architecture:** Application có `IAiAgentClient` (trả `IAsyncEnumerable<AgentEvent>` sau khi agent đã trả header) và feature `Analysis` (phiên, tin nhắn, lượt chat). Infrastructure cài typed HttpClient + resilience (retry trước khi stream, circuit breaker) và parser SSE. Endpoint stream mở lượt chat qua MediatR (lỗi trước stream → ProblemDetails như mọi endpoint), rồi ghi từng event ra `Response.Body` và flush. Agent chạy trong docker-compose (profile `agent`). FE đọc SSE bằng `fetch` + `ReadableStream`.

**Tech Stack:** .NET 9, EF Core 9 + Npgsql, MediatR 12, FluentValidation, `Microsoft.Extensions.Http.Resilience` (Polly v8), xUnit + Testcontainers; React 19 + TanStack Query + Recharts + `react-markdown` + MSW/Vitest.

**Spec:** `docs/superpowers/specs/2026-10-16-agent-integration-design.md` (mục 2 D2/D4, 5, 6, 7, 8, 9 Sprint 4). Bàn giao: `backend/PROGRESS.md`, `frontend/PROGRESS.md`. Hợp đồng agent: `business-analytics-agent/app/main.py`, `app/agent.py` (commit `589ef5b`).

## Global Constraints

- Mọi request tới agent (trừ `/health`) có header `X-API-Key: <Agent:ApiKey>`; body `/chat/stream`: `{"message", "history": [{"role","content"}], "scope": {"tenant_id", "dataset_ids": [<đúng 1 uuid>]}}` (snake_case).
- `message` 1–2000 ký tự. `history` ≤ 50 phần tử, `role` ∈ {`user`,`assistant`}, `content` ≤ 8000 ký tự — backend tự cắt trước khi gửi.
- History gửi agent: tối đa **20 message `Completed` gần nhất** của phiên (= 10 lượt), theo thứ tự thời gian, assistant chỉ gửi `content`, mỗi `content` cắt còn ≤ 8000 ký tự; không gồm câu hỏi đang gửi.
- Event SSE của agent: `step {tool, sql}`, `token {text}`, `chart {type,title,x,y,data}`, `done {answer, charts, sql, usage{steps, latency_ms, input_tokens, output_tokens}}`, `error {code, message}`. Backend chuyển tiếp nguyên `data`; riêng `done` thêm `message_id`.
- Trạng thái message: `Streaming = 0, Completed = 1, Failed = 2, Cancelled = 3` (smallint). Unique index một phần `analysis_messages(session_id) WHERE status = 0`.
- Mã lỗi agent → backend (mục 5.3): `400` → log `Error`, trả `500`; `401` → log `Critical`, trả `503`; mã HTTP khác → log `Error`, trả `503`; không kết nối được → retry 2 lần chỉ trước khi stream, circuit breaker sau 5 lỗi liên tiếp, trả `503`; SSE `error` → message `Failed` (lưu `error_code`), chuyển tiếp.
- HttpClient agent: timeout **4 phút**, `HttpCompletionOption.ResponseHeadersRead`.
- Message `Streaming` tạo quá **5 phút** coi là treo → `Failed` (`error_code = "TIMEOUT"`).
- Endpoint analysis dưới `/api/v1/analysis`, permission `analysis.use`, thêm `RequireScope("analysis")`. Phiên thuộc **người tạo**: user khác (kể cả cùng tenant) nhận 404.
- Gỡ client OAuth `profitbrain-ai-agent`, scope `internal.data`, resource `profitbrain-internal` (D2) — kể cả bản ghi đã seed trong DB dev.
- Package mới: backend chỉ `Microsoft.Extensions.Http.Resilience`; frontend chỉ `react-markdown`. Markdown không render HTML thô (mặc định của react-markdown, không thêm `rehype-raw`).
- Chuỗi giao diện và message lỗi tiếng Việt. Commit message conventional commits tiếng Anh, **không** có dòng `Co-Authored-By`.

**Quyết định của plan (lệch nhẹ so với spec, ghi vào PROGRESS.md ở Task 7):**
- P1. Không có job dọn dẹp chạy mỗi 5 phút. Message `Streaming` quá 5 phút được chuyển `Failed` **khi mở lượt chat mới hoặc đọc tin nhắn của phiên đó**. Lý do: RLS `FORCE` khiến job chạy bằng role app không thấy dòng của tenant nào nếu không đặt tenant. Hiệu ứng người dùng thấy giống hệt: phiên không bị khoá quá 5 phút, tin nhắn treo hiện "Thất bại".
- P2. Agent trong docker-compose map cổng `127.0.0.1:8000:8000` (chỉ loopback) và nằm trong profile `agent`. Lý do: ở dev, API chạy bằng `dotnet run` trên host nên không gọi được service chỉ có trong mạng compose; profile giúp `docker compose up -d` không lỗi khi máy không có repo agent.
- P3. Query/body JSON của API dùng camelCase như API hiện có (`datasetIds`); event SSE gửi FE giữ nguyên snake_case của agent (`message_id`, `latency_ms`), vì backend chuyển tiếp nguyên `data`.
- P4. Phiên mới không có `title` → `"Phân tích " + tên dataset`.

## Review Focus

1. **Huỷ giữa chừng**: client ngắt kết nối khi đang stream → message `Cancelled` được lưu dù `RequestAborted` đã huỷ (ghi DB bằng `CancellationToken.None`), và phiên gửi được câu tiếp theo ngay → test `Client_abort_marks_message_cancelled_and_unlocks_session` (Task 4).
2. **Agent chết trước khi stream**: không để message `Streaming` mồ côi khoá phiên 5 phút → message `Failed` + `503` ProblemDetails → test `Agent_unreachable_fails_message_with_503` (Task 4).
3. **Dataset bị xoá / chưa có version sau khi tạo phiên** → `409` "Dataset chưa sẵn sàng." trước khi gọi agent, không lưu message → test `Deleted_dataset_returns_409_without_calling_agent` (Task 4).
4. **SSE bị cắt giữa event** (chunk TCP tách đôi dòng `data:`, nhiều event trong một chunk, UTF-8 tiếng Việt tách byte) → parser vẫn ra đúng event ở cả backend và FE → `SseReaderTests` (Task 2), `sse.test.ts` (Task 6).
5. **Phiên của người khác** (cùng tenant hoặc tenant khác): đọc, gửi, xoá, feedback đều `404` → test `Other_user_cannot_touch_session` (Task 3).

---

## File Structure

| File | Trách nhiệm |
|---|---|
| `backend/src/ProfitBrain.Domain/Analysis/AnalysisSession.cs`, `AnalysisMessage.cs` | Entity + chuyển trạng thái |
| `backend/src/ProfitBrain.Infrastructure/Persistence/Configurations/AnalysisConfigurations.cs` | Bảng, index, FK |
| migration `AddAnalysis` | Bảng + RLS + unique index một phần |
| `backend/src/ProfitBrain.Application/Abstractions/IAiAgentClient.cs` | Hợp đồng agent + record request/event |
| `backend/src/ProfitBrain.Infrastructure/Agent/*` | `AiAgentClient`, `SseReader`, `AgentOptions`, `AgentHealthCheck`, `AgentSetup` |
| `backend/src/ProfitBrain.Application/Analysis/SessionFeatures.cs` | Tạo/list/xoá phiên, list tin nhắn, feedback |
| `backend/src/ProfitBrain.Application/Analysis/ChatFeatures.cs` | Mở lượt chat, chuyển tiếp + lưu kết quả |
| `backend/src/ProfitBrain.Api/Endpoints/AnalysisEndpoints.cs` | Endpoint REST + SSE |
| `backend/tests/ProfitBrain.IntegrationTests/Support/FakeAgent.cs` | HttpMessageHandler giả trả SSE mẫu |
| `frontend/src/features/analysis/*` | Trang Phân tích |

---

### Task 1: Bảng `analysis_sessions`, `analysis_messages`

**Files:**
- Create: `backend/src/ProfitBrain.Domain/Analysis/AnalysisSession.cs`, `backend/src/ProfitBrain.Domain/Analysis/AnalysisMessage.cs`
- Create: `backend/src/ProfitBrain.Infrastructure/Persistence/Configurations/AnalysisConfigurations.cs`
- Modify: `AppDbContext.cs` (DbSet + query filter), `IApplicationDbContext.cs`
- Create: migration `AddAnalysis` (lệnh `dotnet ef migrations add` ở PROGRESS.md); `Up` gọi `RowLevelSecurity.Enable` cho 2 bảng như `AddDatasets`, `Down` gọi `Disable` trước khi drop.
- Test: `backend/tests/ProfitBrain.IntegrationTests/AnalysisSchemaTests.cs`, `backend/tests/ProfitBrain.UnitTests/Analysis/AnalysisMessageTests.cs`

**Interfaces:**
- Produces:
  - `public enum AnalysisMessageStatus : short { Streaming = 0, Completed = 1, Failed = 2, Cancelled = 3 }`
  - `public class AnalysisSession : ITenantOwned` — `Guid Id, TenantId, UserId; string Title (≤ 200); List<Guid> DatasetIds (cột uuid[]); DateTimeOffset CreatedAt, LastActivityAt; DateTimeOffset? DeletedAt`. Ctor `(Guid tenantId, Guid userId, string title, IReadOnlyList<Guid> datasetIds, DateTimeOffset now)`; `Touch(now)`, `Delete(now)`.
  - `public class AnalysisMessage : ITenantOwned` — `Guid Id, TenantId, SessionId; string Role ("user"|"assistant", ≤ 20); string Content; string? Artifacts (jsonb, `{"charts":[…],"sql":[…]}`); AnalysisMessageStatus Status; string? ErrorCode (≤ 50); int? TokenInput, TokenOutput, LatencyMs; short? Feedback; DateTimeOffset CreatedAt; DateTimeOffset? CompletedAt`.
    - `static AnalysisMessage User(Guid tenantId, Guid sessionId, string content, DateTimeOffset now)` → `Completed`, `CompletedAt = now`.
    - `static AnalysisMessage AssistantPending(Guid tenantId, Guid sessionId, DateTimeOffset now)` → `Streaming`, `Content = ""`, `CreatedAt = now.AddMicroseconds(1)` (comment: để sắp xếp sau câu hỏi; Postgres lưu tới micro giây).
    - `Complete(string answer, string artifactsJson, int inputTokens, int outputTokens, int latencyMs, DateTimeOffset now)`, `Fail(string errorCode, DateTimeOffset now)`, `Cancel(DateTimeOffset now)` — cả ba chỉ hợp lệ khi đang `Streaming`, ngược lại `InvalidOperationException` (như `DatasetVersion.Ensure`).
    - `SetFeedback(short value)` — chỉ assistant `Completed`, `value` ∈ {1, -1}, ngược lại `InvalidOperationException`.
  - `DbSet<AnalysisSession> AnalysisSessions`, `DbSet<AnalysisMessage> AnalysisMessages` trên `IApplicationDbContext`. Query filter: session `DeletedAt == null && (!TenantFilterEnabled || TenantId == CurrentTenantId)`; message chỉ lọc tenant.
  - Index: `analysis_sessions (tenant_id, user_id, last_activity_at)`; `analysis_messages (session_id, created_at)`; unique `analysis_messages (session_id) WHERE status = 0` tên `ux_analysis_messages_session_streaming`. FK message → session cascade, session → tenant cascade.

- [ ] **Step 1: Viết test đơn vị chuyển trạng thái** — `AnalysisMessageTests`: `Complete_sets_fields_and_completed_at`, `Finishing_twice_throws` (Complete rồi Fail → `InvalidOperationException`), `Feedback_only_on_completed_assistant` (user message → throw; assistant Streaming → throw; value 2 → throw; 1 → `Feedback == 1`).
- [ ] **Step 2: Chạy** `dotnet test tests/ProfitBrain.UnitTests --filter AnalysisMessageTests` — Expected: lỗi biên dịch (chưa có kiểu).
- [ ] **Step 3: Viết entity + enum** theo Interfaces.
- [ ] **Step 4: Chạy lại** — Expected: PASS 3/3.
- [ ] **Step 5: Viết test tích hợp** `AnalysisSchemaTests` (`IClassFixture<ApiFactory>`, `[DockerFact]`, seed bằng `AppConnectionString` + `MessageTenantContext` như `CurrentSalesViewTests`):
  - `Rls_hides_other_tenant_sessions_and_messages`: thêm session + message của `TenantA`; đọc bằng context `TenantB` → 0 dòng ở cả 2 bảng; `TenantA` → 1 dòng.
  - `Only_one_streaming_message_per_session`: thêm 2 `AssistantPending` cùng session → `SaveChangesAsync` ném `DbUpdateException` với `PostgresException.SqlState == "23505"`; một `Streaming` + một `Completed` thì lưu được.
  - `Dataset_ids_round_trip_as_uuid_array`: lưu session với 1 dataset id, đọc lại bằng context mới → bằng nhau; `SELECT pg_typeof(dataset_ids)::text` → `uuid[]`.
- [ ] **Step 6: Chạy** `dotnet test tests/ProfitBrain.IntegrationTests --filter AnalysisSchemaTests` — Expected: FAIL (chưa có bảng).
- [ ] **Step 7: Viết configuration, DbSet, filter, tạo migration** `AddAnalysis`; kiểm tra file migration có 2 lệnh `RowLevelSecurity.Enable` và filter `status = 0`.
- [ ] **Step 8: Chạy** test Step 6 + `dotnet ef migrations has-pending-model-changes ...` — Expected: PASS 3/3; "No changes".
- [ ] **Step 9: Commit**
```bash
git add backend/src backend/tests
git commit -m "feat(backend): analysis sessions and messages with RLS"
```

---

### Task 2: `IAiAgentClient` — HttpClient, SSE, resilience, health

**Files:**
- Create: `backend/src/ProfitBrain.Application/Abstractions/IAiAgentClient.cs`
- Modify: `backend/src/ProfitBrain.Application/Common/Exceptions/AppExceptions.cs` (thêm `ServiceUnavailableException`), `backend/src/ProfitBrain.Api/Middleware/GlobalExceptionHandler.cs` (→ `503`, type `service-unavailable`)
- Create: `backend/src/ProfitBrain.Infrastructure/Agent/AgentOptions.cs`, `SseReader.cs`, `AiAgentClient.cs`, `AgentHealthCheck.cs`, `AgentSetup.cs`
- Modify: `Directory.Packages.props` + `ProfitBrain.Infrastructure.csproj` (`Microsoft.Extensions.Http.Resilience` 9.0.0), `backend/src/ProfitBrain.Api/Program.cs` (`.AddAiAgent(builder.Configuration)`)
- Create: `backend/tests/ProfitBrain.IntegrationTests/Support/FakeAgent.cs`; Modify: `Support/ApiFactory.cs`
- Test: `backend/tests/ProfitBrain.UnitTests/Agent/SseReaderTests.cs`, `backend/tests/ProfitBrain.UnitTests/Agent/AiAgentClientTests.cs`, `backend/tests/ProfitBrain.IntegrationTests/AgentClientTests.cs`; Modify: `InfrastructureTests.cs`

**Interfaces:**
- Produces (Application):
  ```csharp
  public interface IAiAgentClient
  {
      /// Trả về khi agent đã gửi header 200; lỗi trước đó → ServiceUnavailableException hoặc InvalidOperationException (agent 400).
      Task<IAsyncEnumerable<AgentEvent>> StreamChatAsync(AgentChatRequest request, CancellationToken ct);
  }
  public sealed record AgentChatRequest(string Message, IReadOnlyList<AgentTurn> History, AgentScope Scope);
  public sealed record AgentTurn(string Role, string Content);
  public sealed record AgentScope(Guid TenantId, IReadOnlyList<Guid> DatasetIds);
  public sealed record AgentEvent(string Name, JsonElement Data);
  public sealed class ServiceUnavailableException(string message) : Exception(message);
  ```
- Produces (Infrastructure):
  - `AgentOptions { const SectionName = "Agent"; string BaseUrl; string ApiKey }` — env `Agent__BaseUrl`, `Agent__ApiKey`; thiếu một trong hai → `InvalidOperationException` lúc `AddAiAgent` (giống thiếu `ConnectionStrings:Postgres`).
  - `internal static class SseReader { static async IAsyncEnumerable<(string Event, string Data)> ReadAsync(Stream stream, [EnumeratorCancellation] CancellationToken ct) }` — đọc bằng `StreamReader` UTF-8 theo dòng; dòng trống kết thúc một event; `event:` (mặc định `message`), nhiều dòng `data:` nối bằng `\n`; bỏ một dấu cách sau dấu `:`; bỏ dòng bắt đầu bằng `:`; event không có `data` thì bỏ qua. `InternalsVisibleTo` cho `ProfitBrain.UnitTests` nếu chưa có.
  - `AddAiAgent(this IServiceCollection, IConfiguration) -> IServiceCollection`: typed client `IAiAgentClient → AiAgentClient` (`BaseAddress`, header `X-API-Key`, `Timeout = 4 phút`), `AddResilienceHandler("agent", …)` gồm **retry** (`MaxRetryAttempts = 2`, chỉ khi `HttpRequestException`/`TimeoutRejectedException`, không retry theo status code) và **circuit breaker** (`FailureRatio = 1.0`, `MinimumThroughput = 5`, `SamplingDuration = 30s`, `BreakDuration = 15s`, cùng predicate); health check `"agent"` tag `ready` (`GET /health` → 200 Healthy, khác → Unhealthy).
  - `AiAgentClient.StreamChatAsync`: POST `/chat/stream` JSON snake_case (`JsonNamingPolicy.SnakeCaseLower`), `ResponseHeadersRead`. 200 → trả enumerable đọc `SseReader`, mỗi event → `AgentEvent(name, JsonDocument.Parse(data).RootElement.Clone())`, dispose response khi enumerator dispose. `400` → log Error + `InvalidOperationException`; `401` → log Critical + `ServiceUnavailableException("AI Agent đang không khả dụng.")`; mã khác → log Error + `ServiceUnavailableException`; `HttpRequestException`/`BrokenCircuitException`/`TaskCanceledException` không do `ct` → `ServiceUnavailableException`. Gửi header `X-Request-Id` = `Activity.Current?.TraceId` nếu có (agent log kèm).
- Produces (test support):
  - `FakeAgent` (singleton trong `ApiFactory`, property `factory.Agent`): `HttpMessageHandler` trả lời `/health` → 200 `{"status":"ok"}`; `/chat/stream` → kịch bản đăng ký theo dataset (`void Script(Guid datasetId, Scenario scenario)`, tra bằng `scope.dataset_ids[0]` của body; chưa đăng ký → `Answer("Theo dữ liệu: 3 đơn")`), để các lớp test chạy song song không giẫm kịch bản của nhau. `public delegate Task<HttpResponseMessage> Scenario(CancellationToken ct)`. Lưu mọi body đã nhận vào `ConcurrentQueue<JsonElement> Requests` (đếm số lần gọi cũng từ đây). Kịch bản (mỗi cái trả một `Scenario`; ở dưới viết tắt kiểu trả về):
    - `static Func<HttpResponseMessage> Answer(string answer)` → SSE `step {"tool":"run_sql","sql":"SELECT 1"}`, `token {"text":"Theo "}`, `chart {"type":"bar","title":"T","x":"k","y":"v","data":[{"k":"A","v":1}]}`, `done {"answer":answer,"charts":[<chart trên>],"sql":["SELECT 1"],"usage":{"steps":2,"latency_ms":1234,"input_tokens":100,"output_tokens":20}}`.
    - `static Func<HttpResponseMessage> StreamError(string code)` → `step` rồi `error {"code":code,"message":"Xử lý thất bại, vui lòng thử lại."}`.
    - `static Func<HttpResponseMessage> Status(HttpStatusCode code)` → body `{"error":{"code":"X","message":"x"}}`.
    - `static Func<HttpResponseMessage> Hang(TaskCompletionSource started)` → trả 200 với content stream gửi `step`, đặt `started`, rồi `ReadAsync` chặn tới khi token đọc của nó bị huỷ (relay huỷ theo `RequestAborted`).
    - `static Func<HttpResponseMessage> Unreachable()` → ném `HttpRequestException`.
  - `ApiFactory` đặt `Agent:BaseUrl = http://agent.test/`, `Agent:ApiKey = test-key`, và `ConfigureTestServices`: `services.AddHttpClient<IAiAgentClient, AiAgentClient>().ConfigurePrimaryHttpMessageHandler(() => Agent)`.

- [ ] **Step 1: Viết `SseReaderTests`** (feed bằng một `Stream` trả từng mảnh do test quy định):
  - `Parses_events_split_across_chunks`: input `"event: token\ndata: {\"text\":\"Xin \"}\n\nevent: done\nda"` + `"ta: {\"answer\":\"chào\"}\n\n"` → `[("token","{\"text\":\"Xin \"}"), ("done","{\"answer\":\"chào\"}")]`.
  - `Utf8_split_inside_character`: bytes của `"event: token\ndata: {\"text\":\"Miền\"}\n\n"` tách giữa 2 byte của `"ề"` → data chứa `"Miền"`.
  - `Multiple_data_lines_and_comments`: `": ping\nevent: x\ndata: a\ndata: b\n\n"` → `[("x","a\nb")]`; `"data: z\n\n"` → `[("message","z")]`.
- [ ] **Step 2: Chạy** `dotnet test tests/ProfitBrain.UnitTests --filter SseReaderTests` — Expected: lỗi biên dịch.
- [ ] **Step 3: Viết `SseReader`.** Chạy lại — Expected: PASS 3/3.
- [ ] **Step 4: Viết `AiAgentClientTests`** (unit, dựng `ServiceCollection` + `AddAiAgent` với config in-memory và `ConfigurePrimaryHttpMessageHandler` trỏ tới một `FakeAgent` mới — đưa `FakeAgent.cs` vào thư mục `Support` của IntegrationTests và link file sang UnitTests bằng `<Compile Include="..\ProfitBrain.IntegrationTests\Support\FakeAgent.cs" Link="Support\FakeAgent.cs" />`):
  - `Sends_api_key_and_snake_case_scope`: gọi với `Scope(tenant, [ds])`, enumerate hết → request có header `X-API-Key: test-key`, body `scope.tenant_id == tenant`, `scope.dataset_ids[0] == ds`, `history[0].role == "user"`; event cuối tên `done`, `Data.GetProperty("answer")` đúng.
  - `Unauthorized_becomes_service_unavailable`: `Status(401)` → `ServiceUnavailableException`.
  - `Bad_request_is_programming_error`: `Status(400)` → `InvalidOperationException`.
  - `Connection_failure_retries_twice_then_unavailable`: `Unreachable()` → `ServiceUnavailableException`, handler bị gọi đúng 3 lần.
  - `Server_error_is_not_retried`: `Status(503)` → `ServiceUnavailableException`, gọi đúng 1 lần.
  - `Missing_config_throws`: thiếu `Agent:ApiKey` → `AddAiAgent` ném `InvalidOperationException`.
- [ ] **Step 5: Chạy** `--filter AiAgentClientTests` — Expected: lỗi biên dịch.
- [ ] **Step 6: Viết Application contract, `ServiceUnavailableException` + mapping 503, `AgentOptions`, `AiAgentClient`, `AgentHealthCheck`, `AgentSetup`, thêm package.** Chạy lại — Expected: PASS 6/6.
- [ ] **Step 7: Sửa `ApiFactory` và `InfrastructureTests.Readiness_…`** thêm `"agent"` vào danh sách check phải có; thêm `AgentClientTests` (`[AgentFact]`): `StartAsync(factory.AgentConnectionString)`, import `DatasetTestFiles.KpiCsv()` bằng `DatasetApi.ImportReadyAsync`, dựng `AiAgentClient` thật (ServiceCollection + `AddAiAgent`, `Agent:BaseUrl` = `agent.Client.BaseAddress`, `Agent:ApiKey = AgentContainer.ApiKey`) → `StreamChatAsync("Có bao nhiêu đơn?", [], new(TenantA, [datasetId]))`: có event `step` với `sql` chứa `COUNT(*)`, event cuối `done` có `answer` bắt đầu bằng `"Theo dữ liệu"` và chứa `4` (4 dòng của `KpiCsv`). Thêm `public Uri BaseAddress => Client.BaseAddress!` nếu cần.
- [ ] **Step 8: Chạy** `dotnet test tests/ProfitBrain.IntegrationTests --filter "InfrastructureTests|AgentClientTests"` — Expected: PASS (AgentClientTests skip nếu không có repo agent; trên máy dev có repo → PASS).
- [ ] **Step 9: Commit**
```bash
git add backend
git commit -m "feat(backend): AI agent client with SSE parsing, retry and circuit breaker"
```

---

### Task 3: Phiên phân tích — CRUD, tin nhắn, feedback

**Files:**
- Create: `backend/src/ProfitBrain.Application/Analysis/SessionFeatures.cs`
- Create: `backend/src/ProfitBrain.Api/Endpoints/AnalysisEndpoints.cs`; Modify: `ApiEndpoints.cs` (`api.MapAnalysisEndpoints()`)
- Test: `backend/tests/ProfitBrain.IntegrationTests/AnalysisSessionApiTests.cs`, `Support/AnalysisApi.cs`

**Interfaces:**
- Consumes: entity Task 1; `DatasetMapping.FindDatasetAsync` (404 nếu không thấy).
- Produces:
  - DTO: `AnalysisSessionDto(Guid Id, string Title, IReadOnlyList<Guid> DatasetIds, DateTimeOffset CreatedAt, DateTimeOffset LastActivityAt)`; `AnalysisMessageDto(Guid Id, string Role, string Content, JsonElement? Artifacts, AnalysisMessageStatus Status, string? ErrorCode, short? Feedback, DateTimeOffset CreatedAt, DateTimeOffset? CompletedAt)` (enum ra chuỗi nhờ `JsonStringEnumConverter` sẵn có).
  - `CreateAnalysisSessionCommand(string? Title, IReadOnlyList<Guid> DatasetIds) : IRequest<AnalysisSessionDto>` — validator: `DatasetIds` đúng 1 phần tử khác rỗng ("Chọn đúng một dataset."), `Title` ≤ 200. Handler: dataset phải tồn tại (404) **và** có `CurrentVersionId` (409 "Dataset chưa có dữ liệu sẵn sàng." như `AnalyticsScope`); title rỗng → `"Phân tích " + dataset.Name` (cắt 200).
  - `ListAnalysisSessionsQuery(int Page = 1, int PageSize = 20) : IRequest<PagedResult<AnalysisSessionDto>>` — chỉ phiên của `currentUser.UserId`, sắp `LastActivityAt` giảm dần; `ApplyPagingRules`.
  - `DeleteAnalysisSessionCommand(Guid Id) : IRequest` — xoá mềm.
  - `ListAnalysisMessagesQuery(Guid SessionId) : IRequest<IReadOnlyList<AnalysisMessageDto>>` — gọi `ReleaseStaleAsync` trước, sắp `CreatedAt` tăng dần. `// shortcut: trả mọi message của phiên, phân trang khi phiên dài > vài trăm message`.
  - `SetMessageFeedbackCommand(Guid MessageId, short Value) : IRequest` — validator `Value` ∈ {1, -1}; message phải thuộc phiên của user (404), không phải assistant `Completed` → 409 "Chỉ đánh giá được câu trả lời đã hoàn tất.".
  - `internal static class AnalysisSessionAccess`:
    - `FindOwnedSessionAsync(this IApplicationDbContext db, Guid id, Guid userId, CancellationToken ct) -> Task<AnalysisSession>` (404 `"phiên phân tích"`).
    - `ReleaseStaleAsync(this IApplicationDbContext db, Guid sessionId, DateTimeOffset now, CancellationToken ct) -> Task` — `ExecuteUpdateAsync`: `Streaming` có `CreatedAt < now - 5 phút` → `Status = Failed, ErrorCode = "TIMEOUT", CompletedAt = now`.
  - Endpoint (group `/analysis`, tag `Analysis`, `RequirePermission(Permissions.AnalysisUse)`, `RequireScope(Scopes.Analysis)`): `POST /sessions` (body `{title?, datasetIds}` → `201` + Location), `GET /sessions` (`[AsParameters]`), `DELETE /sessions/{id:guid}` → `204`, `GET /sessions/{id:guid}/messages`, `POST /messages/{id:guid}/feedback` (body `{value}`) → `204`.
  - `AnalysisApi` (test support): `CreateSessionAsync(HttpClient, Guid datasetId) -> Task<Guid>`; `const string Scopes = "api analysis"`.

- [ ] **Step 1: Viết `AnalysisSessionApiTests`** (`ApiFactory`, client `ClientFor(..., scopes: AnalysisApi.Scopes)`; dataset có dữ liệu tạo bằng `DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping())`):
  - `Create_list_and_delete_session`: POST → 201, `title` bắt đầu bằng `"Phân tích "`, `datasetIds == [ds]`; GET list có phiên; DELETE → 204; GET list không còn; GET messages → 404.
  - `Create_requires_exactly_one_ready_dataset`: `datasetIds: []` → 400 có `errors.datasetIds`; 2 id → 400; dataset chưa upload (`DatasetApi.CreateAsync`) → 409; id ngẫu nhiên → 404.
  - `Other_user_cannot_touch_session`: phiên của `AdminA`; `ViewerA` (cùng tenant) GET messages / DELETE / POST `/sessions/{id}/messages` → 404; `AnalystB` → 404; list của `ViewerA` không chứa phiên.
  - `Requires_analysis_scope`: client `scopes: "api"` → GET `/analysis/sessions` 403.
  - `Feedback_only_on_completed_answer`: seed bằng `AppDbContext` (context tenant A) một user message và một assistant `Completed` trong phiên; POST feedback `{value:1}` lên assistant → 204, GET messages thấy `feedback == 1`; lên user message → 409; `{value: 5}` → 400.
  - `Stale_streaming_message_shows_failed`: seed assistant `Streaming` có `CreatedAt = now - 6 phút` (SQL `UPDATE` bằng admin connection sau khi lưu) → GET messages: `status == "Failed"`, `errorCode == "TIMEOUT"`.
- [ ] **Step 2: Chạy** `--filter AnalysisSessionApiTests` — Expected: lỗi biên dịch / 404.
- [ ] **Step 3: Viết `SessionFeatures.cs`, `AnalysisEndpoints.cs`** (chưa có POST messages — Task 4). `Other_user…` ca POST messages tạm chấp nhận 404/405; Task 4 làm nó thành 404 thật.
- [ ] **Step 4: Chạy lại** — Expected: PASS 6/6.
- [ ] **Step 5: Commit**
```bash
git add backend
git commit -m "feat(backend): analysis sessions, message history and feedback"
```

---

### Task 4: Lượt chat — `POST /analysis/sessions/{id}/messages` (SSE)

**Files:**
- Create: `backend/src/ProfitBrain.Application/Analysis/ChatFeatures.cs`
- Modify: `AnalysisEndpoints.cs`, `backend/src/ProfitBrain.Application/DependencyInjection.cs` (đăng ký `ChatTurnRelay` scoped)
- Test: `backend/tests/ProfitBrain.IntegrationTests/AnalysisChatTests.cs`, `Support/AnalysisApi.cs` (thêm helper SSE)

**Interfaces:**
- Consumes: `IAiAgentClient`, `AgentEvent`, `ServiceUnavailableException` (Task 2); `FindOwnedSessionAsync`, `ReleaseStaleAsync` (Task 3).
- Produces:
  - `StartChatTurnCommand(Guid SessionId, string Content) : IRequest<ChatTurn>`; validator `Content` không rỗng sau `Trim`, ≤ 2000 ("Câu hỏi tối đa 2000 ký tự").
  - `public sealed record ChatTurn(Guid AssistantMessageId, IAsyncEnumerable<AgentEvent> Events)`.
  - Handler theo thứ tự: `FindOwnedSessionAsync` → `ReleaseStaleAsync` → mọi `DatasetIds` vẫn tồn tại và có `CurrentVersionId`, không thì `ConflictException("Dataset chưa sẵn sàng.")` → có message `Streaming` thì `ConflictException("Phiên đang trả lời câu hỏi trước, vui lòng chờ.")` (index unique là lưới an toàn khi hai request đua nhau; `GlobalExceptionHandler` đã map 23505 → 409) → đọc history (Global Constraints) → thêm `User` + `AssistantPending`, `session.Touch`, `SaveChanges` → `agent.StreamChatAsync(new(content, history, new(tenant, datasetIds)), ct)`. Nếu bước cuối ném: `assistant.Fail(ex is ServiceUnavailableException ? "AGENT_UNAVAILABLE" : "INTERNAL_ERROR")`, lưu bằng `CancellationToken.None`, ném lại.
  - `public sealed class ChatTurnRelay(IApplicationDbContext db, TimeProvider clock)` với `IAsyncEnumerable<AgentEvent> RelayAsync(ChatTurn turn, [EnumeratorCancellation] CancellationToken ct)`: yield từng event; với `done` → `Complete(answer, {"charts":…,"sql":…}, usage.input_tokens, usage.output_tokens, usage.latency_ms)`, lưu, rồi yield `done` với `data` = data agent + `"message_id"`; với `error` → `Fail(code)`, lưu, yield; `OperationCanceledException` khi `ct` huỷ → `Cancel`, lưu bằng `CancellationToken.None`, ném lại; stream kết thúc mà chưa có `done`/`error`, hoặc ngoại lệ khác → `Fail("INTERNAL_ERROR")`, lưu, yield `error {"code":"INTERNAL_ERROR","message":"Xử lý thất bại, vui lòng thử lại."}`.
  - Endpoint `POST /analysis/sessions/{id:guid}/messages` body `{content}`: `sender.Send(new StartChatTurnCommand(...))` (lỗi → ProblemDetails bình thường), rồi `ctx.Features.Get<IHttpResponseBodyFeature>()!.DisableBuffering()`, `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `X-Accel-Buffering: no`; với mỗi event của `relay.RelayAsync(turn, ctx.RequestAborted)` ghi `event: {name}\ndata: {json}\n\n` (UTF-8, JSON một dòng) và `FlushAsync`. Trả `Results.Empty`.
  - `AnalysisApi.SendAsync(HttpClient, Guid sessionId, string content) -> Task<(HttpStatusCode Status, List<(string Event, JsonElement Data)> Events)>` — đọc hết SSE bằng parser đơn giản trong test (tách theo `\n\n`).

- [ ] **Step 1: Viết `AnalysisChatTests`** (mỗi test import dataset riêng rồi `factory.Agent.Script(datasetId, …)`; "đổi kịch bản" = gọi `Script` lần nữa cho cùng dataset):
  - `Answer_is_streamed_and_saved`: `Answer("Theo dữ liệu: 3 đơn")` → status 200, `Content-Type` `text/event-stream`, thứ tự event `step, token, chart, done`; `done.message_id` là guid; GET messages: 2 message, `user.content == câu hỏi`, assistant `Completed`, `content == "Theo dữ liệu: 3 đơn"`, `artifacts.sql[0] == "SELECT 1"`, `artifacts.charts[0].type == "bar"`; `token_input == 100`, `token_output == 20`, `latency_ms == 1234` (đọc bằng admin connection).
  - `History_is_last_20_completed_messages_truncated`: seed 30 message `Completed` xen kẽ user/assistant (content assistant cuối dài 9000 ký tự) + 1 `Failed` → gửi câu mới → `factory.Agent.Requests` cuối: `history.Length == 20`, không chứa message `Failed`, mọi `content.Length ≤ 8000`, `message == câu mới`, `scope.dataset_ids == [ds]`, `scope.tenant_id == TenantA`.
  - `Second_message_while_streaming_is_409`: `Hang(started)`; gửi lần 1 (không await), chờ `started`; gửi lần 2 → 409 ProblemDetails; huỷ lần 1.
  - `Client_abort_marks_message_cancelled_and_unlocks_session`: `Hang(started)`; gửi với `CancellationTokenSource`, chờ `started`, `Cancel()`; poll GET messages (tối đa 5 giây) tới khi assistant `Cancelled`; đổi kịch bản sang `Answer` và gửi tiếp → 200.
  - `Agent_stream_error_marks_failed`: `StreamError("LLM_ERROR")` → event cuối `error`, `code == "LLM_ERROR"`; assistant `Failed`, `errorCode == "LLM_ERROR"`.
  - `Agent_unreachable_fails_message_with_503`: `Unreachable()` → 503 `application/problem+json`; assistant `Failed`, `errorCode == "AGENT_UNAVAILABLE"`; gửi lại với `Answer` → 200.
  - `Deleted_dataset_returns_409_without_calling_agent`: tạo phiên, xoá dataset (`DELETE /datasets/{id}`) → gửi → 409; số request agent không tăng; GET messages rỗng.
  - `Empty_or_too_long_question_is_400`: `""` → 400; 2001 ký tự → 400.
  - `Chat_with_real_agent` (`[AgentFact]`): `AgentContainer.StartAsync(factory.AgentConnectionString)`; `factory.WithWebHostBuilder(b => { b.UseSetting("Agent:BaseUrl", agent.BaseAddress); b.UseSetting("Agent:ApiKey", AgentContainer.ApiKey); b.ConfigureTestServices(s => s.AddHttpClient<IAiAgentClient, AiAgentClient>().ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler())); })` → client từ factory đó gửi "Có bao nhiêu đơn?" → event cuối `done`, `answer` bắt đầu bằng `"Theo dữ liệu"`; assistant `Completed`.
- [ ] **Step 2: Chạy** `--filter AnalysisChatTests` — Expected: FAIL (404/405).
- [ ] **Step 3: Viết `ChatFeatures.cs` và endpoint.**
- [ ] **Step 4: Chạy lại** — Expected: PASS 9/9 (hoặc 8 + 1 skip khi không có repo agent).
- [ ] **Step 5: Chạy toàn bộ** `dotnet test` — Expected: xanh, Task 3 `Other_user…` giờ 404 ở POST messages.
- [ ] **Step 6: Commit**
```bash
git add backend
git commit -m "feat(backend): stream chat turns from the AI agent over SSE"
```

---

### Task 5: docker-compose, cấu hình, gỡ client OAuth của agent

**Files:**
- Modify: `backend/docker-compose.yml`, `backend/.env.example`, `backend/README.md`
- Modify: `backend/src/ProfitBrain.Identity/Seed/ClientOptions.cs`, `Seed/StartupSeeder.cs`, `Program.cs` (bỏ `ApiScopes.InternalData` khỏi `RegisterScopes`)
- Test: `backend/tests/ProfitBrain.IntegrationTests/OAuthFlowTests.cs` (thêm test), `backend/tests/ProfitBrain.ArchitectureTests/DockerImageTests.cs` nếu nó kiểm tra compose

**Interfaces:**
- Produces:
  - Service `agent` trong compose:
    ```yaml
    # AI Agent (repo business-analytics-agent). Chạy: docker compose --profile agent up -d
    # Chỉ mở cổng trên loopback: API/Worker chạy trên host ở dev. Cần chạy Identity một lần trước để có role agent.
    agent:
      profiles: [agent]
      build: ${AGENT_REPO_PATH:-../../business-analytics-agent}
      environment:
        DATABASE_URL: postgresql+psycopg://${POSTGRES_AGENT_USER:?…}:${POSTGRES_AGENT_PASSWORD:?…}@postgres:5432/${POSTGRES_DB}
        ALLOWED_TABLES: fact_sales
        AGENT_API_KEY: ${AGENT_API_KEY:?cần khai báo trong .env}
        LLM_PROVIDER: ${AGENT_LLM_PROVIDER:-fake}
      env_file: [{path: .env.agent, required: false}]   # khoá LLM thật (vd. OPENAI_API_KEY), không commit
      ports: ["127.0.0.1:8000:8000"]
      depends_on: {postgres: {condition: service_healthy}}
    ```
    (tên biến khoá LLM thật lấy theo README của repo agent.)
  - `.env.example`: `AGENT_API_KEY`, `AGENT_LLM_PROVIDER=fake`, `Agent__BaseUrl=http://localhost:8000`, `Agent__ApiKey=${AGENT_API_KEY}`; xoá `Clients__AiAgent__Secret`. `.gitignore` của `backend/` có `.env.agent` (kiểm tra `.gitignore` gốc, thêm nếu thiếu — file `.gitignore` gốc đang có thay đổi chưa commit của người dùng: **chỉ thêm 1 dòng, không stage phần khác**, hoặc dùng `backend/.gitignore` nếu có).
  - Seeder: bỏ `ClientIds.AiAgent`, `ApiScopes.InternalData`, `ApiResources.Internal`, `ClientOptions.AiAgent` và lời gọi upsert; thêm `RemoveLegacyAsync`: nếu còn application `"profitbrain-ai-agent"` hoặc scope `"internal.data"` trong DB thì xoá (log Information).

- [ ] **Step 1: Viết test** trong `OAuthFlowTests` (`IdentityFactory`): `Legacy_ai_agent_client_and_scope_are_removed` — tạo application `profitbrain-ai-agent` (confidential, secret bất kỳ) và scope `internal.data` bằng `IOpenIddictApplicationManager`/`IOpenIddictScopeManager` trong scope DI của factory, chạy lại `StartupSeeder` (lấy từ `factory.Services.GetServices<IHostedService>().OfType<StartupSeeder>()`, `InternalsVisibleTo` nếu cần) → `FindByClientIdAsync` null, `FindByNameAsync("internal.data")` null; discovery `/.well-known/openid-configuration` `scopes_supported` không chứa `internal.data`.
- [ ] **Step 2: Chạy** `--filter Legacy_ai_agent` — Expected: FAIL (client còn).
- [ ] **Step 3: Sửa seeder/options/Program; sửa compose, `.env.example`, README** (mục chạy dev: `docker compose --profile agent up -d` sau khi Identity đã chạy một lần; bảng cấu hình thêm `Agent__*`, bỏ `Clients__AiAgent__Secret`).
- [ ] **Step 4: Chạy** test Step 1 + `docker compose --profile agent config -q` trong `backend/` — Expected: PASS; compose hợp lệ (không lỗi biến khi `.env` có đủ biến mới — thêm vào `backend/.env` local của người dùng 3 dòng `AGENT_API_KEY`, `Agent__BaseUrl`, `Agent__ApiKey`, **ghi rõ trong báo cáo cuối**).
- [ ] **Step 5: Commit**
```bash
git add backend/docker-compose.yml backend/.env.example backend/README.md backend/src/ProfitBrain.Identity backend/tests
git commit -m "feat(backend): run the AI agent in docker-compose; drop the agent OAuth client"
```

---

### Task 6: FE-5 — trang Phân tích AI

**Files:**
- Modify: `frontend/package.json` (`react-markdown` ^10.1.0), `frontend/src/api/client.ts` (thêm `apiStream`), `frontend/src/components/layout/nav.ts` (+ `nav.test.ts`), `frontend/src/app/router.tsx`, `frontend/src/test/msw/handlers.ts` nếu cần handler mặc định
- Create: `frontend/src/features/analysis/types.ts`, `api.ts`, `sse.ts`, `useChat.ts`, `AnalysisPage.tsx`, `ChatPanel.tsx`, `AgentChart.tsx`
- Test: `frontend/src/features/analysis/sse.test.ts`, `AnalysisPage.test.tsx`

**Interfaces:**
- Consumes: endpoint Task 3–4; `useDatasetOptions` (`features/dashboard/api.ts`) để chọn dataset khi tạo phiên; token màu `--color-series-1`; `Panel`, `Button`, `Select`, `EmptyState`, `Spinner` có sẵn.
- Produces:
  - `apiStream(path: string, req?: ApiRequest): Promise<Response>` trong `client.ts`: dùng chung `withAuthRetry` + `send`, `Accept: text/event-stream` (sửa `send` chỉ đặt `Accept: application/json` khi request chưa có `Accept`), `!res.ok` → `throw await toApiError(res)`.
  - `readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: string }>` trong `sse.ts` — cùng quy tắc với `SseReader` backend (`TextDecoder` với `{stream: true}`).
  - Types: `AnalysisSession {id, title, datasetIds, createdAt, lastActivityAt}`, `AnalysisMessage {id, role: 'user'|'assistant', content, artifacts: {charts: AgentChartSpec[], sql: string[]} | null, status: 'Streaming'|'Completed'|'Failed'|'Cancelled', errorCode, feedback: 1|-1|null, createdAt, completedAt}`, `AgentChartSpec {type: 'bar'|'line'|'pie', title, x, y, data: Record<string, unknown>[]}`.
  - `api.ts`: `analysisKeys`, `useSessions()` (`/analysis/sessions?pageSize=50`), `useCreateSession()`, `useDeleteSession()`, `useMessages(sessionId)`, `useFeedback(sessionId)`.
  - `useChat(sessionId)` → `{ send(content: string): Promise<void>; cancel(): void; live: { text: string; step: string | null; charts: AgentChartSpec[] } | null; error: string | null; busy: boolean }`: POST bằng `apiStream` + `AbortController`; `step` → `"Đang truy vấn dữ liệu…"` (tool `run_sql`) / `"Đang vẽ biểu đồ…"` (`make_chart`); `token` nối vào `text`; `chart` thêm vào `charts`; `done`/`error`/abort/lỗi HTTP → `live = null`, invalidate `useMessages` (bản lưu trên server thay toàn bộ text đã stream — spec 5.1); lỗi HTTP 409 → `error = problem.title`.
  - Route `/analysis` và `/analysis/:sessionId` (cùng `AnalysisPage`, `RequirePermission` `analysis.use`); nav `{ to: '/analysis', label: 'Phân tích AI', icon: MessageSquareText, permission: Permissions.AnalysisUse }` đặt sau "Tổng quan".
  - UI: cột trái danh sách phiên + form tạo phiên (chọn dataset có `currentVersionId`); cột phải `ChatPanel`: tin nhắn (assistant render `react-markdown`), `AgentChart` (Recharts bar/line/pie theo `x`/`y`, màu series token, kèm `<details>` "Xem bảng số liệu" như dashboard), nút "Xem SQL" (`<details>` liệt kê `artifacts.sql` trong `<pre>`), 👍/👎 (`aria-pressed`, nhãn "Hữu ích"/"Không hữu ích") chỉ trên assistant `Completed`, `Failed` → "Không trả lời được." + nút "Thử lại" (gửi lại nội dung user message liền trước), `Cancelled` → "Đã huỷ.", ô nhập (Enter gửi, Shift+Enter xuống dòng, tối đa 2000 ký tự), nút "Huỷ" khi `busy`.

- [ ] **Step 1: Viết `sse.test.ts`**: `split across chunks` (2 chunk như `SseReaderTests`), `utf8 split inside a character` (`"Miền"` tách byte), `comments and multi-line data` → kết quả như backend.
- [ ] **Step 2: Chạy** `npx vitest run src/features/analysis/sse.test.ts` — Expected: FAIL (không có module).
- [ ] **Step 3: Viết `sse.ts`.** Chạy lại — Expected: PASS 3/3.
- [ ] **Step 4: Viết `AnalysisPage.test.tsx`** (MSW; SSE trả bằng `new HttpResponse(stream, { headers: { 'Content-Type': 'text/event-stream' } })` với `ReadableStream` tự đẩy chunk):
  - `lists sessions and creates one for a ready dataset`: không có phiên → EmptyState; chọn dataset, bấm "Tạo phiên" → POST body `{datasetIds: ['d1']}`, chuyển tới `/analysis/s1`.
  - `streams an answer then shows the saved message`: gửi "Doanh thu?" → thấy "Đang truy vấn dữ liệu…" rồi text token; sau `done`, GET messages trả assistant `Completed` content `**Tổng** 3 đơn` → render `<strong>Tổng</strong>`; "Xem SQL" chứa `SELECT 1`; biểu đồ có tiêu đề "T".
  - `cancel aborts the stream`: SSE không bao giờ kết thúc → bấm "Huỷ" → request bị abort (`request.signal.aborted` trong handler), nút gửi bật lại.
  - `failed answer offers retry`: GET messages có assistant `Failed` → "Không trả lời được." + "Thử lại" gửi lại đúng nội dung user message trước đó.
  - `409 shows the server message`: POST messages trả 409 `{title: 'Phiên đang trả lời câu hỏi trước, vui lòng chờ.'}` → hiện alert đúng câu.
  - `feedback toggles`: bấm "Hữu ích" → POST `/analysis/messages/m2/feedback` body `{value: 1}`.
  - `nav.test.ts`: user có `analysis.use` thấy "Phân tích AI"; không có thì không.
- [ ] **Step 5: Chạy** `npx vitest run src/features/analysis src/components/layout` — Expected: FAIL.
- [ ] **Step 6: `npm install react-markdown@^10.1.0`; viết `apiStream`, types, api, useChat, các component, route, nav.**
- [ ] **Step 7: Chạy** `npm run typecheck && npm run lint && npm test` — Expected: 0 lỗi, toàn bộ PASS.
- [ ] **Step 8: Commit**
```bash
git add frontend
git commit -m "feat(frontend): AI analysis chat with streaming, charts, SQL view and feedback"
```

---

### Task 7: Kiểm chứng thật và tài liệu

**Files:**
- Modify: `backend/PROGRESS.md` (Sprint 4 xong, quyết định P1–P4 thành các dòng quyết định mới, chi tiết Sprint 4, sửa mục "Bắt đầu lại ở phiên sau" cho đúng hiện tại), `frontend/PROGRESS.md` (FE-5), `frontend/frontend-plan.md` (C.2: ghi chú đã làm theo spec), `backend/backend-web-design.md` (chỉ nếu còn nhắc Token Exchange/`profitbrain-ai-agent` ngoài các đoạn đã trỏ sang spec)

- [ ] **Step 1: Chạy toàn bộ** `cd backend && dotnet build -c Release && dotnet test` và `cd frontend && npm run typecheck && npm run lint && npm test && npm run build` — Expected: 0 warning backend, tất cả PASS; ghi số test vào PROGRESS.
- [ ] **Step 2: E2E thủ công với agent thật** (spec: tiêu chí xong): `docker compose up -d` → Identity (tạo role agent) → `docker compose --profile agent up -d --build` → Api; dùng token PKCE (script `pkce.sh` trong scratchpad của phiên trước, hoặc đăng nhập qua FE) tạo phiên trên dataset `sales.csv` và gửi một câu bằng `curl -N` → thấy `step … done`; GET messages thấy `Completed`. Với `AGENT_LLM_PROVIDER=fake` nếu không có khoá LLM — ghi rõ chế độ đã dùng vào PROGRESS.
- [ ] **Step 3: Cập nhật tài liệu** như Files.
- [ ] **Step 4: Commit**
```bash
git add backend/PROGRESS.md frontend/PROGRESS.md frontend/frontend-plan.md backend/backend-web-design.md
git commit -m "docs: sprint 4 progress"
```
