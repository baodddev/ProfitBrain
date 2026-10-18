# Sprint 6: Hardening — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chặn lạm dụng AI (quota token theo tenant/ngày, rate limit chat theo user), ghi audit "AI đã đọc dữ liệu gì", nối trace API/Worker ↔ agent bằng OpenTelemetry + `traceparent`, và đo tải 20 phiên chat song song.

**Architecture:** Quota là bộ đếm Redis `INCRBY` theo `tenant + ngày giờ VN`, kiểm tra trong `StartChatTurnHandler` trước khi gọi agent, cộng dồn khi `ChatTurnRelay` nhận `done`. Rate limit dùng `Microsoft.AspNetCore.RateLimiting` (fixed window theo `sub`) gắn riêng endpoint gửi câu hỏi. Audit là bảng `audit_logs` (RLS) ghi cùng `SaveChanges` với câu trả lời hoàn tất. Tracing dùng OpenTelemetry SDK (ASP.NET Core, HttpClient, Npgsql, MassTransit) xuất OTLP sang Seq; một `DelegatingHandler` gắn `traceparent` vào mọi request tới agent. Load test là script k6 chạy với agent `LLM_PROVIDER=fake`.

**Tech Stack:** .NET 9, EF Core 9 + Npgsql, StackExchange.Redis (đã có qua `Microsoft.Extensions.Caching.StackExchangeRedis`), ASP.NET Core RateLimiting (có sẵn trong framework), OpenTelemetry .NET 1.12.0, k6 (chạy bằng image `grafana/k6:0.57.0`), Testcontainers.Redis 4.15.0.

**Spec:** `docs/superpowers/specs/2026-10-16-agent-integration-design.md` mục 9 "Sprint 6: Hardening" (và mục 10 việc A7 phía agent, đã xong).

## Global Constraints

- Quota: "đếm `token_input + token_output` theo tenant mỗi ngày trong Redis; vượt thì trả `429` trước khi gọi agent."
- Rate limit "theo user cho endpoint chat" — chỉ `POST /api/v1/analysis/sessions/{id}/messages`.
- Audit: "mỗi assistant message ghi `audit_logs` (action `analysis.query`, metadata = các SQL đã chạy)".
- Observability: "OpenTelemetry ở API/Worker; truyền header `traceparent` sang agent".
- Load test: "20 phiên chat song song với agent ở chế độ LLM giả (A9), đo p95 và kiểm tra pool kết nối Postgres của agent".
- MFA và đăng nhập ngoài: tuỳ chọn — **không làm** trong plan này (ghi vào PROGRESS "Để lại").
- Lỗi trả ProblemDetails tiếng Việt như các sprint trước; secret chỉ trong `backend/.env` (gitignored); commit message tiếng Anh, conventional, **không** có dòng `Co-Authored-By`.
- Mọi bảng mới có `tenant_id` phải bật RLS bằng `RowLevelSecurity.Enable` trong migration (như `AddNotifications`).
- "Ngày" của quota theo giờ Việt Nam: UTC+7 cố định (Việt Nam không có giờ mùa hè).

## Review Focus

1. **Redis mất kết nối** → chat vẫn chạy (quota "fail-open", log cảnh báo), không 500. Test: Task 1 `RedisTokenQuota_unreachable_fails_open`.
2. **Qua nửa đêm giờ VN** (23:59 → 00:01 +07, tức 16:59 → 17:01 UTC) → bộ đếm sang ngày mới, `Retry-After` đếm tới 00:00 +07. Test: Task 1 `QuotaDayTests`.
3. **Hai user cùng tenant, một user bị rate limit** → user kia vẫn gửi được; quota thì dùng chung tenant. Test: Task 2 `Rate_limit_is_per_user`.
4. **Header `traceparent` sai định dạng** từ client → request vẫn chạy (ASP.NET Core bỏ qua, tạo trace mới), agent vẫn nhận một `traceparent` hợp lệ. Test: Task 4 `Invalid_traceparent_starts_new_trace`.
5. **Câu trả lời Failed/Cancelled** không ghi audit, không cộng quota (agent không gửi `sql`/`usage` khi không có `done`). Test: Task 3 `Failed_answer_writes_no_audit`.

---

### Task 1: Quota token theo tenant/ngày (Redis) + lỗi 429

**Files:**
- Create: `backend/src/ProfitBrain.Application/Abstractions/ITokenQuota.cs`
- Create: `backend/src/ProfitBrain.Application/Analysis/QuotaDay.cs`, `backend/src/ProfitBrain.Application/Analysis/QuotaOptions.cs`
- Create: `backend/src/ProfitBrain.Infrastructure/Quota/RedisTokenQuota.cs`, `backend/src/ProfitBrain.Infrastructure/Quota/InMemoryTokenQuota.cs`
- Modify: `backend/src/ProfitBrain.Application/Common/Exceptions/AppExceptions.cs` (thêm `TooManyRequestsException`)
- Modify: `backend/src/ProfitBrain.Api/Middleware/GlobalExceptionHandler.cs` (429 + `Retry-After`)
- Modify: `backend/src/ProfitBrain.Application/Analysis/ChatFeatures.cs` (kiểm tra trong `StartChatTurnHandler`, cộng trong `ChatTurnRelay.CompleteAsync`)
- Modify: `backend/src/ProfitBrain.Infrastructure/DependencyInjection.cs` (đăng ký quota + `IConnectionMultiplexer` khi có Redis)
- Modify: `backend/src/ProfitBrain.Identity/.../UnavailableDataServices.cs` nếu Identity build cần stub (`ITokenQuota` không dùng ở Identity → chỉ sửa khi build báo thiếu)
- Modify: `backend/Directory.Packages.props`, `backend/tests/ProfitBrain.IntegrationTests/ProfitBrain.IntegrationTests.csproj` (`Testcontainers.Redis` 4.15.0)
- Modify: `backend/tests/ProfitBrain.IntegrationTests/Support/ApiFactory.cs` (`Quota:DailyTokensPerTenant` = `1000000` mặc định cho test)
- Test: `backend/tests/ProfitBrain.UnitTests/Analysis/QuotaDayTests.cs`, `backend/tests/ProfitBrain.IntegrationTests/QuotaTests.cs`, `backend/tests/ProfitBrain.IntegrationTests/RedisTokenQuotaTests.cs`

**Interfaces:**
- Produces:
  ```csharp
  // Application/Abstractions/ITokenQuota.cs
  public interface ITokenQuota
  {
      Task<long> GetUsedAsync(Guid tenantId, DateOnly day, CancellationToken ct);
      Task AddAsync(Guid tenantId, DateOnly day, long tokens, CancellationToken ct);
  }
  // Application/Analysis/QuotaDay.cs
  public static class QuotaDay
  {
      public static readonly TimeSpan Offset = TimeSpan.FromHours(7);
      public static DateOnly Of(DateTimeOffset now);
      public static int SecondsUntilNextDay(DateTimeOffset now); // ≥ 1
  }
  // Application/Analysis/QuotaOptions.cs
  public sealed class QuotaOptions { public const string SectionName = "Quota"; public long DailyTokensPerTenant { get; set; } = 200_000; }
  // Common/Exceptions
  public sealed class TooManyRequestsException(string message, int retryAfterSeconds) : Exception(message) { public int RetryAfterSeconds { get; } = retryAfterSeconds; }
  ```
- Redis key: `profitbrain:quota:{tenantId:N}:{day:yyyyMMdd}`, `INCRBY` rồi `EXPIRE` 48 giờ.
- 429 ProblemDetails: `type` `…/too-many-requests`, `title` = message của exception, header `Retry-After` = `RetryAfterSeconds`.
- Thông báo quota: `"Tổ chức đã dùng hết hạn mức AI hôm nay. Hạn mức được làm mới lúc 00:00."`

- [ ] **Step 1: Viết test lỗi**

`QuotaDayTests`:
```csharp
[Theory]
[InlineData("2026-10-17T16:59:00+00:00", "2026-10-17", 60)]   // 23:59 giờ VN
[InlineData("2026-10-17T17:01:00+00:00", "2026-10-18", 86340)] // 00:01 giờ VN
public void Day_and_reset_follow_vietnam_time(string utc, string day, int seconds)
{
    var now = DateTimeOffset.Parse(utc);
    QuotaDay.Of(now).Should().Be(DateOnly.Parse(day));
    QuotaDay.SecondsUntilNextDay(now).Should().Be(seconds);
}
```

`QuotaTests` (integration, `ApiFactory`, fake agent):
- `Over_quota_returns_429_without_calling_agent`: dùng `factory.WithWebHostBuilder(b => b.UseSetting("Quota:DailyTokensPerTenant", "100"))`; gửi một câu (fake trả usage 100 + 20) → 200; câu thứ hai → `429`, `Retry-After` có và > 0, title đúng thông báo quota; `factory.Agent` chỉ nhận **1** request `/chat/stream` cho dataset đó; không có message `Streaming`/mới nào được thêm sau câu thứ hai.
- `Completed_answer_adds_input_plus_output_tokens`: gửi một câu → `ITokenQuota.GetUsedAsync(TenantA, QuotaDay.Of(now))` tăng đúng **120**.

`RedisTokenQuotaTests` (Testcontainers Redis `redis:7-alpine`):
- `Adds_and_reads_per_tenant_and_day`: hai lần `AddAsync(t, d, 50)` → `GetUsedAsync(t, d)` = 100; tenant khác = 0; ngày khác = 0; key có TTL trong (0, 48h].
- `RedisTokenQuota_unreachable_fails_open`: multiplexer trỏ `localhost:1,abortConnect=false,connectTimeout=200` → `GetUsedAsync` trả `0`, `AddAsync` không ném.

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `dotnet test backend/tests/ProfitBrain.UnitTests --filter FullyQualifiedName~QuotaDay` và `dotnet test backend/tests/ProfitBrain.IntegrationTests --filter "FullyQualifiedName~QuotaTests|FullyQualifiedName~RedisTokenQuota"`
Expected: FAIL (build error: `QuotaDay`, `ITokenQuota` chưa có).

- [ ] **Step 3: Cài đặt**

- `QuotaDay`: `now.ToOffset(Offset)` → `DateOnly.FromDateTime(local.Date)`; giây tới nửa đêm kế tiếp của giờ VN.
- `RedisTokenQuota(IConnectionMultiplexer redis, ILogger<RedisTokenQuota>)`: `StringIncrementAsync` + `KeyExpireAsync(48h)`; `GetUsedAsync` đọc `StringGetAsync` (null → 0). Bắt `RedisException`/`RedisTimeoutException`: log Warning, trả 0 / bỏ qua (fail-open).
- `InMemoryTokenQuota`: `ConcurrentDictionary<(Guid, DateOnly), long>` — dùng khi `ConnectionStrings:Redis` rỗng (dev không Redis, test).
- DI: có Redis → `services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(redis + ",abortConnect=false"))` + `RedisTokenQuota`; không có → `InMemoryTokenQuota` singleton. `services.Configure<QuotaOptions>(configuration.GetSection(QuotaOptions.SectionName))`.
- `StartChatTurnHandler`: inject `ITokenQuota`, `IOptions<QuotaOptions>`; ngay sau `FindOwnedSessionAsync`, nếu `used >= DailyTokensPerTenant` → `throw new TooManyRequestsException(thông báo, QuotaDay.SecondsUntilNextDay(now))`.
- `ChatTurnRelay.CompleteAsync`: sau `SaveChangesAsync`, `await quota.AddAsync(message.TenantId, QuotaDay.Of(now), input + output, CancellationToken.None)`.
- `GlobalExceptionHandler`: map `TooManyRequestsException` → 429, `type` `too-many-requests`, đặt `Retry-After`.
- `appsettings.json` của Api: `"Quota": { "DailyTokensPerTenant": 200000 }`.

- [ ] **Step 4: Chạy lại test của Step 2, rồi cả `AnalysisChatTests`**

Expected: PASS hết.

- [ ] **Step 5: Commit**

```bash
git add backend
git commit -m "feat(backend): daily AI token quota per tenant in Redis, 429 before calling the agent"
```

---

### Task 2: Rate limit chat theo user

**Files:**
- Create: `backend/src/ProfitBrain.Api/RateLimiting/ChatRateLimit.cs`
- Modify: `backend/src/ProfitBrain.Api/Program.cs` (`AddChatRateLimit`, `app.UseRateLimiter()` ngay sau `UseAuthorization`)
- Modify: `backend/src/ProfitBrain.Api/Endpoints/AnalysisEndpoints.cs` (`.RequireRateLimiting(ChatRateLimit.Policy)` chỉ trên `POST /sessions/{id}/messages`)
- Modify: `backend/src/ProfitBrain.Api/appsettings.json` (`"RateLimiting": { "ChatPerMinute": 10 }`)
- Modify: `backend/tests/ProfitBrain.IntegrationTests/Support/ApiFactory.cs` (`RateLimiting:ChatPerMinute` = `1000` cho test khác)
- Test: `backend/tests/ProfitBrain.IntegrationTests/ChatRateLimitTests.cs`

**Interfaces:**
- Produces: `public static class ChatRateLimit { public const string Policy = "chat"; public static IServiceCollection AddChatRateLimit(this IServiceCollection services, IConfiguration configuration); }`
- Fixed window 1 phút, `PermitLimit = RateLimiting:ChatPerMinute`, `QueueLimit = 0`, partition key = claim `sub` (không có thì `RemoteIpAddress`).
- Từ chối: 429 ProblemDetails `type` `…/too-many-requests`, `title` `"Bạn gửi câu hỏi quá nhanh. Vui lòng thử lại sau ít phút."`, header `Retry-After` từ `MetadataName.RetryAfter` (làm tròn lên giây, tối thiểu 1).

- [ ] **Step 1: Viết test lỗi**

Dùng `factory.WithWebHostBuilder(b => b.UseSetting("RateLimiting:ChatPerMinute", "2"))`.
- `Third_message_within_a_minute_is_429`: cùng user gửi 3 câu (đợi mỗi câu stream xong) → 200, 200, 429; 429 có `Retry-After` và title đúng; agent nhận đúng 2 request.
- `Rate_limit_is_per_user`: AdminA dùng hết 2 lượt; AnalystA (cùng tenant, scope `api analysis`, phiên của chính AnalystA) gửi → 200.
- `Other_endpoints_are_not_limited`: sau khi bị 429, `GET /analysis/sessions` vẫn 200.

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `dotnet test backend/tests/ProfitBrain.IntegrationTests --filter FullyQualifiedName~ChatRateLimit`
Expected: FAIL (câu thứ 3 trả 200).

- [ ] **Step 3: Cài đặt** theo Interfaces.

- [ ] **Step 4: Chạy lại** → PASS; chạy `AnalysisChatTests` → PASS.

- [ ] **Step 5: Commit**

```bash
git add backend
git commit -m "feat(backend): per-user rate limit on sending chat messages"
```

---

### Task 3: Audit `analysis.query` + `GET /audit-logs`

**Files:**
- Create: `backend/src/ProfitBrain.Domain/Audit/AuditLog.cs`
- Create: `backend/src/ProfitBrain.Infrastructure/Persistence/Configurations/AuditLogConfiguration.cs`
- Create: migration `AddAuditLogs` (`dotnet ef migrations add AddAuditLogs`), thêm `RowLevelSecurity.Enable(migrationBuilder, "audit_logs")` / `Disable` như `AddNotifications`
- Create: `backend/src/ProfitBrain.Application/Audit/AuditFeatures.cs`, `backend/src/ProfitBrain.Api/Endpoints/AuditEndpoints.cs`
- Modify: `IApplicationDbContext`, `AppDbContext` (`DbSet<AuditLog> AuditLogs`), `ApiEndpoints.cs` (map)
- Modify: `backend/src/ProfitBrain.Application/Analysis/ChatFeatures.cs` (`ChatTurn` mang thêm thông tin; ghi audit trong `CompleteAsync`)
- Test: `backend/tests/ProfitBrain.IntegrationTests/AuditTests.cs`

**Interfaces:**
- Produces:
  ```csharp
  public static class AuditActions { public const string AnalysisQuery = "analysis.query"; }
  public sealed class AuditLog : ITenantOwned
  {
      public static AuditLog Record(Guid tenantId, Guid? userId, string action, string? entityType, Guid? entityId,
          string metadataJson, DateTimeOffset now);
      // Id, TenantId, UserId, Action (≤100), EntityType (≤50), EntityId, Metadata (jsonb), CreatedAt
  }
  public sealed record ChatTurn(Guid AssistantMessageId, Guid SessionId, IReadOnlyList<Guid> DatasetIds,
      string Question, IAsyncEnumerable<AgentEvent> Events);   // sửa mọi chỗ tạo ChatTurn
  public sealed record ListAuditLogsQuery(int Page = 1, int PageSize = 20, string? Action = null)
      : IRequest<PagedResult<AuditLogDto>>;
  public sealed record AuditLogDto(Guid Id, Guid? UserId, string? UserEmail, string Action, string? EntityType,
      Guid? EntityId, JsonElement Metadata, DateTimeOffset CreatedAt);
  ```
- Bảng `audit_logs`: index `(tenant_id, created_at)`; `metadata` jsonb.
- Audit của câu trả lời: `action` `analysis.query`, `entity_type` `analysis_message`, `entity_id` = id câu trả lời, `user_id` = người hỏi (`ICurrentUser.UserId` inject vào `ChatTurnRelay`), metadata
  `{"session_id": …, "dataset_ids": [...], "question": "…", "sql": [...]}` — `sql` lấy từ event `done` (giống `artifacts.sql`).
- Ghi trong **cùng** `SaveChangesAsync` với `message.Complete(...)` (hoàn tất và audit cùng thành công hoặc cùng thất bại).
- `GET /api/v1/audit-logs?page=&pageSize=&action=` → `RequirePermission(Permissions.AuditRead)`; mới nhất trước; `UserEmail` lấy từ bảng user (null nếu user không còn); `PageSize` 1–100 (validator).

- [ ] **Step 1: Viết test lỗi**

- `Completed_answer_writes_analysis_query_audit`: gửi "Có bao nhiêu đơn?" → `GET /audit-logs?action=analysis.query` (Admin) có 1 dòng cho `entityId` = message id; `userId` = AdminA; `metadata.sql[0]` = `"SELECT 1"`; `metadata.dataset_ids[0]` = datasetId; `metadata.question` = câu hỏi; `metadata.session_id` = sessionId.
- `Failed_answer_writes_no_audit`: fake `StreamError("LLM_ERROR")` → không có dòng audit nào với `entityId` = message đó.
- `Audit_requires_audit_read_and_is_tenant_scoped`: Viewer của tenant A → 403; một client tenant B có `audit.read` (tạo theo cách `ApiFactory.ClientFor` đang tạo Admin, với `TenantB`) → 200 nhưng không có dòng nào của tenant A.

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `dotnet test backend/tests/ProfitBrain.IntegrationTests --filter FullyQualifiedName~AuditTests`
Expected: FAIL (404 `/audit-logs`).

- [ ] **Step 3: Cài đặt** theo Interfaces; tạo migration; kiểm tra file migration có `RowLevelSecurity.Enable`.

- [ ] **Step 4: Chạy lại** → PASS; chạy `AnalysisChatTests` + `RowLevelSecurityTests` → PASS.

- [ ] **Step 5: Commit**

```bash
git add backend
git commit -m "feat(backend): audit every completed AI answer with the SQL it ran; GET /audit-logs"
```

---

### Task 4: OpenTelemetry ở API/Worker + `traceparent` sang agent

**Files:**
- Create: `backend/src/ProfitBrain.Infrastructure/Observability/TelemetrySetup.cs`
- Create: `backend/src/ProfitBrain.Infrastructure/Agent/AgentTraceHandler.cs`
- Modify: `backend/src/ProfitBrain.Infrastructure/Agent/AgentSetup.cs` (`.AddHttpMessageHandler<AgentTraceHandler>()`)
- Modify: `backend/src/ProfitBrain.Api/Program.cs`, `backend/src/ProfitBrain.Worker/Program.cs`
- Modify: `backend/Directory.Packages.props`, `ProfitBrain.Infrastructure.csproj`, `ProfitBrain.Api.csproj`
- Modify: `backend/src/ProfitBrain.Api/appsettings.Development.json`, `backend/src/ProfitBrain.Worker/appsettings.Development.json` (`"OpenTelemetry": { "OtlpEndpoint": "http://localhost:5341/ingest/otlp/v1/traces" }`)
- Modify: `backend/tests/ProfitBrain.IntegrationTests/Support/FakeAgent.cs` (`Received` thêm `TraceParent`)
- Test: `backend/tests/ProfitBrain.IntegrationTests/TracePropagationTests.cs`, thêm 1 assertion vào `ReportTests`

**Interfaces:**
- Packages (thêm vào `Directory.Packages.props`): `OpenTelemetry.Extensions.Hosting` 1.12.0, `OpenTelemetry.Instrumentation.Http` 1.12.0, `OpenTelemetry.Instrumentation.AspNetCore` 1.12.0 (chỉ Api), `OpenTelemetry.Exporter.OpenTelemetryProtocol` 1.12.0, `Npgsql.OpenTelemetry` 9.0.3. Nếu restore báo thiếu bản, dùng bản 1.x/9.0.x mới nhất có trên nuget và ghi ruling.
- `public static IServiceCollection AddTelemetry(this IServiceCollection services, IConfiguration configuration, string serviceName, Action<TracerProviderBuilder>? configure = null)`: resource `serviceName`; `AddHttpClientInstrumentation()`, `AddNpgsql()`, `AddSource("MassTransit")`; OTLP exporter (`HttpProtobuf`) **chỉ khi** `OpenTelemetry:OtlpEndpoint` không rỗng.
- Api: `.AddTelemetry(builder.Configuration, "ProfitBrain.Api", t => t.AddAspNetCoreInstrumentation(o => o.Filter = c => !c.Request.Path.StartsWithSegments("/health")))`. Worker: `.AddTelemetry(builder.Configuration, "ProfitBrain.Worker")`.
- `AgentTraceHandler : DelegatingHandler`: nếu `Activity.Current` khác null và request chưa có header `traceparent` → thêm `traceparent` = `Activity.Current.Id` (định dạng W3C). Lý do không dựa vào propagator mặc định: nó nằm trong `SocketsHttpHandler`, bị bỏ qua khi primary handler bị thay (test) — và không ghi đè header đã có nên chạy thật không bị trùng.
- `FakeAgent.Received(string Path, JsonElement Body, string? ApiKey, string? TraceParent)`.

- [ ] **Step 1: Viết test lỗi**

`TracePropagationTests`:
- `Chat_request_carries_callers_trace_id_to_agent`: client gửi header `traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01` → request `/chat/stream` mà fake agent nhận có `TraceParent` bắt đầu bằng `00-4bf92f3577b34da6a3ce929d0e0e4736-` và span id **khác** `00f067aa0ba902b7`.
- `Invalid_traceparent_starts_new_trace`: header `traceparent: rác` → 200; agent nhận `TraceParent` khớp regex `^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$`.
`ReportTests.Generates_report_with_files_and_notification`: thêm `request.TraceParent.Should().MatchRegex("^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$")` (request `/report` do Worker gửi).

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `dotnet test backend/tests/ProfitBrain.IntegrationTests --filter "FullyQualifiedName~TracePropagation|FullyQualifiedName~Generates_report"`
Expected: FAIL (`TraceParent` null).

- [ ] **Step 3: Cài đặt** theo Interfaces.

- [ ] **Step 4: Chạy lại** → PASS; chạy toàn bộ `dotnet test backend` → PASS.

- [ ] **Step 5: Kiểm chứng thủ công** (khi có Docker): chạy Api + Worker + agent, gửi một câu chat → Seq có trace `ProfitBrain.Api` gồm span HTTP vào, span Npgsql, span HttpClient tới agent; log agent có dòng `request … trace=00-<cùng trace id>-…`. Không có Docker → ghi "chưa kiểm chứng" vào PROGRESS.

- [ ] **Step 6: Commit**

```bash
git add backend
git commit -m "feat(backend): OpenTelemetry tracing in Api and Worker; propagate traceparent to the AI agent"
```

---

### Task 5: Load test k6 (20 phiên chat song song, LLM giả)

**Files:**
- Create: `loadtest/chat.js`, `loadtest/get-dev-token.sh`, `loadtest/agent-connections.sh`, `loadtest/README.md`

**Interfaces:**
- `chat.js` (k6): env `API_URL` (mặc định `https://host.docker.internal:5002/api/v1`), `TOKEN`, `DATASET_ID`; `options = { scenarios: { chat: { executor: 'per-vu-iterations', vus: 20, iterations: 1, maxDuration: '5m' } }, insecureSkipTLSVerify: true, thresholds: { http_req_failed: ['rate<0.01'], 'http_req_duration{name:send}': ['p(95)<15000'] } }`. Mỗi VU: tạo phiên (`POST /analysis/sessions`), gửi **3** câu tuần tự (tag `name: send`, đọc hết body SSE, `check` body chứa `event: done`).
- `get-dev-token.sh`: Auth Code + PKCE với tài khoản admin dev (mật khẩu đọc từ `backend/.env` `Seed__AdminPassword`), cookie jar trong `mktemp -d` và `trap 'rm -rf "$TMP"' EXIT`, **chỉ in token ra stdout, không ghi file nào trong repo**.
- `agent-connections.sh`: mỗi giây `docker exec profitbrain-postgres-1 psql -At -c "select count(*) from pg_stat_activity where usename='profitbrain_agent'"`, in giá trị lớn nhất khi dừng (Ctrl+C).
- README: cách chạy (agent `LLM_PROVIDER=fake`; Api chạy với `RateLimiting__ChatPerMinute=1000` và `Quota__DailyTokensPerTenant=100000000` vì cả 20 VU dùng một user/tenant), lệnh `docker run --rm -i -e TOKEN -e DATASET_ID grafana/k6:0.57.0 run - < loadtest/chat.js`, và bảng kết quả.

- [ ] **Step 1: Viết script** theo Interfaces; `bash -n loadtest/*.sh` → không lỗi cú pháp.

- [ ] **Step 2: Chạy** (cần Docker: compose + agent fake + Identity + Api + Worker + dataset mẫu "Ban le mau")

Run: `bash loadtest/agent-connections.sh` (cửa sổ khác) rồi `TOKEN=$(bash loadtest/get-dev-token.sh) DATASET_ID=<id> docker run --rm -i -e TOKEN -e DATASET_ID grafana/k6:0.57.0 run - < loadtest/chat.js`
Expected: thresholds đạt (`http_req_failed` < 1%), 60 câu đều có `done`; ghi p95 của `send`, số kết nối agent lớn nhất, và có/không lỗi pool ở log agent vào bảng kết quả của README và `backend/PROGRESS.md`.
Không có Docker → dừng ở Step 1, ghi "chưa chạy" + ruling vào ledger.

- [ ] **Step 3: Commit**

```bash
git add loadtest
git commit -m "test: k6 load test for 20 parallel chat sessions against the fake-LLM agent"
```

---

### Task 6: Tài liệu Sprint 6

**Files:**
- Modify: `backend/PROGRESS.md` (Sprint 6 ✅, số test, quyết định mới: quota fail-open, ngày theo UTC+7, audit cùng transaction, `AgentTraceHandler`, MFA/đăng nhập ngoài để lại), `backend/README.md` (khoá cấu hình `Quota:DailyTokensPerTenant`, `RateLimiting:ChatPerMinute`, `OpenTelemetry:OtlpEndpoint`; cách xem trace trong Seq), `backend/backend-web-design.md` (bảng `audit_logs`, endpoint `/audit-logs`)

- [ ] **Step 1: Cập nhật tài liệu**; `dotnet build -c Release backend` → 0 warning; `dotnet test backend` → PASS (ghi tổng số).
- [ ] **Step 2: Commit**

```bash
git add backend/PROGRESS.md backend/README.md backend/backend-web-design.md
git commit -m "docs: sprint 6 progress"
```

---

## Ngoài phạm vi

- MFA, đăng nhập ngoài (spec: tuỳ chọn).
- Quota cho `/report` (agent chưa trả `usage` ở `/report`); trang FE xem audit log; quota theo gói (Pro/Free) — một con số cấu hình cho mọi tenant.
- FE-7 (Playwright, a11y, CSP, lazy route): plan riêng sau sprint này.
