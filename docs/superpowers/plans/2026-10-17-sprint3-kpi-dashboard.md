# Sprint 3: Dữ liệu dùng chung, KPI và dashboard — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** View `current_sales` dùng chung cho dashboard và AI Agent, role Postgres `profitbrain_agent` chỉ đọc, API KPI/metrics có cache theo version, trang Dashboard cố định ở frontend.

**Architecture:** Migration EF tạo view `current_sales` (security_invoker, RLS vẫn áp dụng); `DatabaseMigrator` chạy thêm script SQL tạo role agent + thu hồi `set_config`. Application có feature `Analytics` đọc `CurrentSales` (keyless entity) qua EF, cache JSON trong `IDistributedCache` với key chứa `current_version_id`. Frontend thêm `features/dashboard` dùng Recharts.

**Tech Stack:** .NET 9, EF Core 9 + Npgsql, MediatR 12, FluentValidation, xUnit + Testcontainers; React 19 + TanStack Query + Recharts + MSW/Vitest.

**Spec:** `docs/superpowers/specs/2026-10-16-agent-integration-design.md` (mục 4, 4.1, 8, 9 Sprint 3, 11). Bàn giao: `backend/PROGRESS.md`, `frontend/PROGRESS.md`.

## Global Constraints

- Công thức KPI **đúng như agent** (`business-analytics-agent/app/report.py`): `revenue = SUM(revenue)`, `gross_profit = SUM(revenue - COALESCE(cost, 0))`, `gross_margin_pct = 100 * gross_profit / revenue` (0 nếu revenue = 0), `orders = COUNT(*)`, `units = SUM(quantity)`, `discount = SUM(discount)`, `avg_order_value = revenue / orders` (0 nếu orders = 0). Làm tròn 2 chữ số như `_r()` của agent.
- Mã KPI (thứ tự hiển thị): `revenue, gross_profit, gross_margin_pct, orders, units, discount, avg_order_value`.
- Kỳ trước = cùng độ dài, kết thúc ngay trước `from` (ngày bao gồm cả hai đầu).
- Cache key: `tenant:{tenantId}:dsv:{currentVersionId}:{hash(query)}`, TTL 1 giờ, không xoá cache thủ công.
- Role agent: `NOSUPERUSER NOBYPASSRLS`, `SELECT` chỉ trên `current_sales, fact_sales, datasets`, `default_transaction_read_only = on` (**bắt buộc**, agent dựa vào nó), `statement_timeout = '10s'`, `idle_in_transaction_session_timeout = '15s'`; `REVOKE EXECUTE ON FUNCTION pg_catalog.set_config(text, text, boolean) FROM PUBLIC` rồi `GRANT` lại cho role app.
- Mọi endpoint mới dưới `/api/v1`, permission `kpi.read`. Không thêm package backend. Frontend chỉ thêm `recharts`.
- Bỏ theo D5: không có `GET/POST /kpis`, `kpi_definitions`, `kpi_snapshots`, `dashboards`, `react-grid-layout`, `KpiRecomputeConsumer` (cache theo version đã thay thế).
- Chuỗi giao diện và message lỗi bằng tiếng Việt, như code hiện có.

**Quyết định của plan (lệch nhẹ so với spec, ghi vào PROGRESS.md ở Task 7):**
- P1. View `current_sales` có thêm cột `tenant_id` (đặt đầu). Lý do: để EF Global Query Filter (lớp 1) lọc được như mọi entity khác, không chỉ dựa vào RLS. Agent không bị ảnh hưởng vì scope CTE chọn đúng 11 cột.
- P2. Script role đặt ở `backend/src/ProfitBrain.Infrastructure/Persistence/Sql/agent-role.sql` (embedded resource), không phải `backend/deploy/sql/`. Lý do: Dockerfile chỉ `COPY src/`; DBA vẫn chạy file này bằng `psql -v ...`.
- P3. Query string dùng camelCase (`datasetId`) như API hiện có, thay vì `dataset_id` trong spec.
- P4. Dashboard yêu cầu `from`/`to` bắt buộc; FE lấy mặc định từ `minDate/maxDate` của dataset.

## Review Focus

1. **App role sau khi REVOKE `set_config`**: `TenantConnectionInterceptor`, Worker (`TenantConsumeFilter`) và Identity vẫn phải chạy; migrator chạy lại mỗi lần Identity khởi động ở dev nên script phải idempotent → test ở Task 2 (`Migrator_is_idempotent_and_app_role_keeps_set_config`).
2. **Dataset không dùng được**: dataset của tenant khác / đã xoá → 404; chưa có version Ready → 409, không trả 500 hay số 0 gây hiểu nhầm → test ở Task 3.
3. **Kỳ rỗng / kỳ trước bằng 0**: không chia cho 0 ở backend (margin, AOV = 0) và FE hiện "—" thay vì `Infinity%` → test `KpiMathTests` (Task 3) và `kpiChange.test.ts` (Task 6).
4. **Upload version mới** khi cache đang có số cũ → số mới ngay, không cần xoá cache → test ở Task 3.
5. **Dòng có `cost`/`quantity`/`discount` NULL** phải tính như agent (`COALESCE(cost,0)`, SUM bỏ NULL) → fixture `KpiCsv` có dòng thiếu cost; so khớp với agent ở Task 5.

---

## File Structure

| File | Trách nhiệm |
|---|---|
| `backend/src/ProfitBrain.Domain/Datasets/CurrentSale.cs` | Read model keyless của view |
| `backend/src/ProfitBrain.Infrastructure/Persistence/Configurations/DatasetConfigurations.cs` | Thêm `CurrentSaleConfiguration` (`ToView`) |
| `backend/src/ProfitBrain.Infrastructure/Persistence/Migrations/*_AddCurrentSalesView.cs` | `CREATE VIEW` / `DROP VIEW` |
| `backend/src/ProfitBrain.Infrastructure/Persistence/Sql/agent-role.sql` | Role agent + REVOKE, chạy được bằng psql và migrator |
| `backend/src/ProfitBrain.Infrastructure/Persistence/DatabaseMigrator.cs` | Thêm `EnsureAgentRoleAsync` |
| `backend/src/ProfitBrain.Application/Analytics/AnalyticsScope.cs` | Lấy version hiện hành, lọc `CurrentSales`, cache |
| `backend/src/ProfitBrain.Application/Analytics/KpiFeatures.cs` | `KpiMath`, `GetKpiSummaryQuery` |
| `backend/src/ProfitBrain.Application/Analytics/MetricsFeatures.cs` | Timeseries, breakdown/top |
| `backend/src/ProfitBrain.Api/Endpoints/AnalyticsEndpoints.cs` | `/kpis/summary`, `/metrics/*` |
| `frontend/src/features/dashboard/*` | Trang Dashboard |

---

### Task 1: View `current_sales` và entity `CurrentSale`

**Files:**
- Create: `backend/src/ProfitBrain.Domain/Datasets/CurrentSale.cs`
- Modify: `backend/src/ProfitBrain.Infrastructure/Persistence/Configurations/DatasetConfigurations.cs`, `backend/src/ProfitBrain.Infrastructure/Persistence/AppDbContext.cs` (DbSet + query filter), `backend/src/ProfitBrain.Application/Abstractions/IApplicationDbContext.cs`
- Create: migration `AddCurrentSalesView` (lệnh `dotnet ef migrations add` ở PROGRESS.md)
- Modify: `backend/tests/ProfitBrain.IntegrationTests/Support/DatasetApi.cs` (thêm `ImportReadyAsync`), `backend/tests/ProfitBrain.IntegrationTests/Support/DatasetTestFiles.cs` (thêm `KpiCsv`, `KpiMapping`)
- Test: `backend/tests/ProfitBrain.IntegrationTests/CurrentSalesViewTests.cs`

**Interfaces:**
- Produces:
  - `public class CurrentSale : ITenantOwned` — thuộc tính `{ get; private set; }`: `Guid TenantId, Guid DatasetId, DateOnly TxnDate, string? ProductCode, ProductName, Category, Region, Channel, CustomerSegment, decimal? Quantity, decimal Revenue, decimal? Cost, decimal? Discount`.
  - `DbSet<CurrentSale> CurrentSales { get; }` trên `IApplicationDbContext`; query filter `!TenantFilterEnabled || c.TenantId == CurrentTenantId`.
  - `DatasetApi.ImportReadyAsync(HttpClient client, byte[] csv, object mapping, Guid? datasetId = null) -> Task<(Guid DatasetId, Guid VersionId)>`: tạo dataset nếu `datasetId` null, upload; nếu version `AwaitingMapping` thì POST mapping; chờ `Ready` (assert Ready). Gom logic `ImportSalesAsync` của `DatasetImportTests` vào đây và cho test đó gọi lại.
  - `DatasetTestFiles.KpiCsv()` — UTF-8, đúng nội dung:
    ```
    txn_date,product_name,category,region,channel,quantity,revenue,cost,discount
    2025-01-10,A,X,Bắc,Web,2,1000,600,10
    2025-01-20,B,Y,Nam,Shop,1,500,,0
    2025-02-05,A,X,Nam,Web,3,1500,900,20
    2024-12-15,A,X,Bắc,Web,1,400,300,0
    ```
    `DatasetTestFiles.KpiMapping()` — culture `vi-VN`, map 1-1 9 cột trên, `extraColumns` rỗng.

- [ ] **Step 1: Viết test lỗi** `CurrentSalesViewTests` (`IClassFixture<ApiFactory>`, `[DockerFact]`):
  - `View_returns_only_current_version_of_live_datasets`: import `KpiCsv` (4 dòng) → upload lại 1 file 1 dòng (`2025-01-15,A,X,Bắc,Web,1,700,0,0`, tự import vì mapping đã lưu) → dùng role app + `set_config('app.tenant_id', TenantA)` đếm `SELECT count(*) FROM current_sales WHERE dataset_id = @id` = **1**; `DELETE /datasets/{id}` → đếm = **0**.
  - `View_respects_rls`: cùng dataset, set tenant B → 0; không set tenant → 0.
  - `Ef_reads_view_with_tenant_filter`: resolve `IApplicationDbContext` trong scope của API (tenant A) → `CurrentSales.Where(dataset_id).SumAsync(Revenue)` = 3400.
- [ ] **Step 2: Chạy** `dotnet test tests/ProfitBrain.IntegrationTests --filter CurrentSalesViewTests` → FAIL (`relation "current_sales" does not exist` / thiếu `CurrentSales`).
- [ ] **Step 3: Implement.** `CurrentSaleConfiguration`: `b.HasNoKey(); b.ToView("current_sales");` precision giống `FactSaleConfiguration`. Migration `Up`:
  ```sql
  CREATE VIEW current_sales WITH (security_invoker = true) AS
  SELECT f.tenant_id, d.id AS dataset_id, f.txn_date, f.product_code, f.product_name, f.category, f.region,
         f.channel, f.customer_segment, f.quantity, f.revenue, f.cost, f.discount
  FROM fact_sales f
  JOIN datasets d ON d.current_version_id = f.dataset_version_id AND d.deleted_at IS NULL;
  ```
  `Down`: `DROP VIEW IF EXISTS current_sales;`. Role app đã có `SELECT ON ALL TABLES` lúc migrator chạy (view tính là relation), nên không cần grant thêm.
- [ ] **Step 4: Chạy lại** test trên + `dotnet ef migrations has-pending-model-changes -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure` → PASS / "No changes".
- [ ] **Step 5: Commit** `feat(backend): current_sales view shared by dashboard and agent`

---

### Task 2: Role `profitbrain_agent` và thu hồi `set_config`

**Files:**
- Create: `backend/src/ProfitBrain.Infrastructure/Persistence/Sql/agent-role.sql`
- Modify: `backend/src/ProfitBrain.Infrastructure/ProfitBrain.Infrastructure.csproj` (`<EmbeddedResource Include="Persistence\Sql\agent-role.sql" LogicalName="agent-role.sql" />`)
- Modify: `backend/src/ProfitBrain.Infrastructure/Persistence/DatabaseMigrator.cs`, `backend/src/ProfitBrain.Identity/Seed/StartupSeeder.cs:34`
- Modify: `backend/tests/ProfitBrain.IntegrationTests/Support/ApiFactory.cs`, `backend/.env.example`
- Test: `backend/tests/ProfitBrain.IntegrationTests/AgentRoleTests.cs`

**Interfaces:**
- Produces:
  - `DatabaseMigrator.MigrateAsync(string adminConnectionString, string appConnectionString, string? agentConnectionString = null, CancellationToken cancellationToken = default)`. `agentConnectionString` null/rỗng → bỏ qua role agent (log không cần). StartupSeeder truyền `configuration.GetConnectionString("PostgresAgent")`.
  - `ApiFactory.AgentRole = "profitbrain_agent"`, `AgentRolePassword = "agent-role-password"`, `ApiFactory.AgentConnectionString` (cùng host/port/db với admin). `ApiFactory.InitializeAsync` truyền nó vào migrator.
  - `.env.example`: `POSTGRES_AGENT_USER=profitbrain_agent`, `POSTGRES_AGENT_PASSWORD=change-me-agent`, `ConnectionStrings__PostgresAgent="Host=localhost;Port=${POSTGRES_PORT};Database=${POSTGRES_DB};Username=${POSTGRES_AGENT_USER};Password=${POSTGRES_AGENT_PASSWORD}"` kèm comment "Role chỉ đọc cho AI Agent (Sprint 4 dùng làm DATABASE_URL của agent)".

Script dùng biến psql dạng literal `:'agent_user'`, `:'agent_password'`, `:'app_user'` và đưa chúng vào `DO` block qua GUC tạm (psql không thay biến bên trong `$$`). Migrator đọc embedded resource và thay ba token đó bằng literal SQL (`'` nhân đôi), rồi chạy bằng connection admin. Cách chạy cho DBA ghi ở đầu file: `psql -v agent_user=profitbrain_agent -v agent_password=... -v app_user=profitbrain_app -f agent-role.sql`.

```sql
SELECT set_config('profitbrain.agent_user', :'agent_user', false),
       set_config('profitbrain.agent_password', :'agent_password', false),
       set_config('profitbrain.app_user', :'app_user', false);
DO $$
DECLARE
  agent text := current_setting('profitbrain.agent_user');
  app   text := current_setting('profitbrain.app_user');
BEGIN
  EXECUTE format('%s ROLE %I WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L',
    CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = agent) THEN 'ALTER' ELSE 'CREATE' END,
    agent, current_setting('profitbrain.agent_password'));
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), agent);
  EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', agent);
  EXECUTE format('GRANT SELECT ON current_sales, fact_sales, datasets TO %I', agent);
  EXECUTE format('ALTER ROLE %I SET default_transaction_read_only = on', agent);
  EXECUTE format('ALTER ROLE %I SET statement_timeout = %L', agent, '10s');
  EXECUTE format('ALTER ROLE %I SET idle_in_transaction_session_timeout = %L', agent, '15s');
  REVOKE EXECUTE ON FUNCTION pg_catalog.set_config(text, text, boolean) FROM PUBLIC;
  EXECUTE format('GRANT EXECUTE ON FUNCTION pg_catalog.set_config(text, text, boolean) TO %I', app);
END $$;
```

- [ ] **Step 1: Viết test lỗi** `AgentRoleTests` (`[DockerFact]`). Mỗi test mở connection bằng `AgentConnectionString`, `BEGIN; SET LOCAL app.tenant_id = '<uuid>'` (đúng cách agent làm). Dữ liệu: `ImportReadyAsync(KpiCsv)` cho tenant A.
  - `Agent_sees_only_scoped_tenant`: tenant A → `SELECT count(*) FROM current_sales WHERE dataset_id=@id` = 4; tenant B → 0; không `SET LOCAL` → 0.
  - `Agent_cannot_call_set_config`: `SELECT set_config('app.tenant_id', @other, true)` → `PostgresException.SqlState == "42501"`.
  - `Agent_cannot_write`: `SHOW default_transaction_read_only` = `"on"`; `INSERT INTO fact_sales (...)` → `PostgresException` với SqlState `"25006"` (read-only) hoặc `"42501"` (không có quyền) — cả hai lớp đều chặn, thứ tự kiểm tra là chi tiết của Postgres.
  - `Agent_cannot_read_other_tables`: `SELECT 1 FROM asp_net_users LIMIT 1` → `"42501"`.
  - `Agent_role_has_safe_attributes`: `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user` → cả hai false; `SHOW statement_timeout` = `"10s"`.
  - `Migrator_is_idempotent_and_app_role_keeps_set_config`: gọi `DatabaseMigrator.MigrateAsync(admin, app, agent)` lần nữa không lỗi; role app chạy `SELECT set_config('app.tenant_id', @t, false)` thành công. (Toàn bộ test Sprint 1–2 cũng phải còn xanh.)
- [ ] **Step 2: Chạy** `--filter AgentRoleTests` → FAIL (role không tồn tại).
- [ ] **Step 3: Implement** script, embedded resource, `EnsureAgentRoleAsync(admin, app, agent, ct)` chạy sau `EnsureAppRoleAsync`; `ApiFactory`, `StartupSeeder`, `.env.example`. Nếu `agent.Username` trùng admin hoặc app → `InvalidOperationException` (tránh cấp read-only cho role đang dùng).
- [ ] **Step 4: Chạy** toàn bộ `dotnet test` → PASS (kể cả `RowLevelSecurityTests`, `DatasetImportTests`).
- [ ] **Step 5: Commit** `feat(backend): read-only profitbrain_agent role and set_config revoke`

---

### Task 3: KPI summary + cache theo version

**Files:**
- Create: `backend/src/ProfitBrain.Application/Analytics/AnalyticsScope.cs`, `backend/src/ProfitBrain.Application/Analytics/KpiFeatures.cs`
- Create: `backend/src/ProfitBrain.Api/Endpoints/AnalyticsEndpoints.cs`; Modify: `backend/src/ProfitBrain.Api/Endpoints/ApiEndpoints.cs` (`api.MapAnalyticsEndpoints();`)
- Test: `backend/tests/ProfitBrain.UnitTests/Analytics/KpiMathTests.cs`, `backend/tests/ProfitBrain.UnitTests/Analytics/AnalyticsCacheKeyTests.cs`, `backend/tests/ProfitBrain.IntegrationTests/KpiApiTests.cs`

**Interfaces:**
- Consumes: `CurrentSales`, `Datasets` (Task 1), `ICurrentUser.TenantId`, `IDistributedCache` (đã đăng ký ở Infrastructure), `NotFoundException`, `ConflictException`.
- Produces:
  - `public interface IAnalyticsFilter { Guid DatasetId { get; } DateOnly From { get; } DateOnly To { get; } string? Region { get; } }`
  - `internal sealed class AnalyticsScope(IApplicationDbContext db, ICurrentUser user, IDistributedCache cache)` (đăng ký scoped trong `Application/DependencyInjection.cs`):
    - `Task<Guid> CurrentVersionAsync(Guid datasetId, CancellationToken ct)` — không thấy dataset (khác tenant/đã xoá) → `NotFoundException("dataset", id)`; `CurrentVersionId` null → `ConflictException("Dataset chưa có dữ liệu sẵn sàng.")`.
    - `IQueryable<CurrentSale> Sales(IAnalyticsFilter f, DateOnly from, DateOnly to)` — `AsNoTracking`, lọc `DatasetId`, `TxnDate` trong `[from, to]`, `Region == f.Region` nếu có (so khớp chính xác như agent).
    - `Task<T> CachedAsync<T>(Guid versionId, object query, Func<Task<T>> compute, CancellationToken ct)` — JSON `System.Text.Json`, TTL 1 giờ.
  - `public static class AnalyticsCacheKey { public static string For(Guid tenantId, Guid versionId, object query) }` → `$"tenant:{tenantId}:dsv:{versionId}:{hex}"`, `hex` = SHA-256 của `query.GetType().Name + JsonSerializer.Serialize(query, query.GetType())`.
  - `public sealed record KpiTotals(decimal Revenue, decimal GrossProfit, int Orders, decimal Units, decimal Discount)`
  - `public sealed record KpiValueDto(string Code, decimal Value, decimal Previous)`
  - `public sealed record KpiSummaryDto(DateOnly From, DateOnly To, DateOnly PreviousFrom, DateOnly PreviousTo, IReadOnlyList<KpiValueDto> Kpis)`
  - `public static class KpiMath { IReadOnlyList<(string Code, decimal Value)> Compute(KpiTotals t); (DateOnly From, DateOnly To) PreviousPeriod(DateOnly from, DateOnly to); }`
  - `public sealed record GetKpiSummaryQuery(Guid DatasetId, DateOnly From, DateOnly To, string? Region) : IRequest<KpiSummaryDto>, IAnalyticsFilter`
  - Validator dùng chung `AnalyticsFilterRules` (extension trên `AbstractValidator<T> where T : IAnalyticsFilter`): `DatasetId` khác rỗng; `From <= To` ("Ngày bắt đầu phải trước ngày kết thúc"); `To.DayNumber - From.DayNumber <= 3660`; `Region` ≤ 500 ký tự.
  - Endpoint `GET /api/v1/kpis/summary?datasetId&from&to&region` (`[AsParameters]`, `RequirePermission(Permissions.KpiRead)`, tag "Analytics").

Tổng hợp một lần mỗi kỳ: `Sales(...).GroupBy(_ => 1).Select(g => new KpiTotals(g.Sum(x => x.Revenue), g.Sum(x => x.Revenue - (x.Cost ?? 0)), g.Count(), g.Sum(x => x.Quantity) ?? 0, g.Sum(x => x.Discount) ?? 0)).FirstOrDefaultAsync()` (null → toàn 0). Handler: version → cache(query) → 2 truy vấn (kỳ này, kỳ trước) → zip theo code.

- [ ] **Step 1: Viết test lỗi (unit)**
  ```csharp
  [Fact] public void Compute_matches_agent_formulas()
  {
      var k = KpiMath.Compute(new KpiTotals(3000m, 1500m, 3, 6m, 30m)).ToDictionary(x => x.Code, x => x.Value);
      k.Keys.Should().Equal("revenue", "gross_profit", "gross_margin_pct", "orders", "units", "discount", "avg_order_value");
      k["gross_margin_pct"].Should().Be(50.00m); k["avg_order_value"].Should().Be(1000.00m); k["orders"].Should().Be(3);
  }
  [Fact] public void Compute_empty_period_has_no_division_by_zero() =>
      KpiMath.Compute(new KpiTotals(0, 0, 0, 0, 0)).Should().OnlyContain(x => x.Value == 0);
  [Fact] public void Margin_rounds_to_two_decimals() =>
      KpiMath.Compute(new KpiTotals(3m, 1m, 1, 0, 0)).Single(x => x.Code == "gross_margin_pct").Value.Should().Be(33.33m);
  [Fact] public void Previous_period_has_same_length_and_ends_before_from() =>
      KpiMath.PreviousPeriod(new(2025, 1, 1), new(2025, 2, 28)).Should().Be((new DateOnly(2024, 11, 3), new DateOnly(2024, 12, 31)));
  // AnalyticsCacheKeyTests
  [Fact] public void Key_contains_tenant_and_version_and_differs_by_query() { /* For(t,v,q1) StartsWith $"tenant:{t}:dsv:{v}:"; For(t,v,q1) == For(t,v,q1 copy); != For(t,v,q2 khác Region); != For(t,v2,q1) */ }
  ```
- [ ] **Step 2: Viết test lỗi (integration)** `KpiApiTests`, dữ liệu `ImportReadyAsync(KpiCsv)` tenant A:
  - `Summary_returns_seven_kpis_with_previous_period`: `from=2025-01-01&to=2025-02-28` → `revenue 3000/400`, `gross_profit 1500/100`, `gross_margin_pct 50/25`, `orders 3/1`, `units 6/1`, `discount 30/0`, `avg_order_value 1000/400`; `previousFrom = 2024-11-03`.
  - `Summary_filters_by_region`: `region=Nam` → revenue 2000, gross_profit 1100, orders 2, gross_margin_pct 55.
  - `Summary_reflects_new_version_without_cache_invalidation`: gọi summary (cache), upload file 1 dòng (như Task 1) chờ Ready, gọi lại → revenue 700.
  - `Summary_of_other_tenant_dataset_is_404`: client tenant B (`AnalystB`) → 404.
  - `Summary_of_dataset_without_data_is_409`: dataset mới tạo, chưa upload → 409.
  - `Summary_validates_range`: `from > to` → 400 có lỗi trường `from`; Viewer A gọi được (200).
- [ ] **Step 3: Chạy** `dotnet test --filter "KpiMathTests|AnalyticsCacheKeyTests|KpiApiTests"` → FAIL (chưa có type/endpoint).
- [ ] **Step 4: Implement** theo Interfaces.
- [ ] **Step 5: Chạy lại** → PASS; `dotnet test tests/ProfitBrain.ArchitectureTests` → PASS (handler `internal sealed`).
- [ ] **Step 6: Commit** `feat(backend): KPI summary with per-version cache`

---

### Task 4: Metrics API (timeseries, breakdown, top)

**Files:**
- Create: `backend/src/ProfitBrain.Application/Analytics/MetricsFeatures.cs`
- Modify: `backend/src/ProfitBrain.Api/Endpoints/AnalyticsEndpoints.cs`
- Test: `backend/tests/ProfitBrain.IntegrationTests/MetricsApiTests.cs`

**Interfaces:**
- Consumes: `AnalyticsScope`, `IAnalyticsFilter`, `AnalyticsFilterRules` (Task 3).
- Produces:
  - `public sealed record MetricRowDto(string? Key, decimal Revenue, decimal GrossProfit, int Orders)` — dùng cho cả ba endpoint (`Key` = kỳ hoặc giá trị chiều; null = dữ liệu thiếu chiều đó).
  - `public sealed record GetTimeseriesQuery(Guid DatasetId, DateOnly From, DateOnly To, string? Region, string Granularity = "month") : IRequest<IReadOnlyList<MetricRowDto>>, IAnalyticsFilter` — `Granularity` ∈ {`day`, `month`}; `day` thì khoảng ≤ 366 ngày. Key `"yyyy-MM"` / `"yyyy-MM-dd"`, sắp tăng dần; chỉ có kỳ có dữ liệu (không lấp kỳ trống).
  - `public sealed record GetBreakdownQuery(Guid DatasetId, DateOnly From, DateOnly To, string? Region, string Dimension, int? Limit = null) : IRequest<IReadOnlyList<MetricRowDto>>, IAnalyticsFilter` — `Dimension` ∈ {`category`, `region`, `channel`, `customer_segment`, `product_name`} (map sang selector cột bằng `switch`, không ghép chuỗi); `Limit` null hoặc 1–50; sắp `Revenue` giảm dần.
  - Endpoint: `GET /metrics/timeseries?…&granularity=month`, `GET /metrics/breakdown?…&dimension=region`, `GET /metrics/top?…&dimension=product_name&limit=10` (top = `GetBreakdownQuery` với mặc định `dimension=product_name`, `limit=10`). Tất cả `kpi.read`, cache qua `CachedAsync`.

- [ ] **Step 1: Viết test lỗi** `MetricsApiTests` (KpiCsv, `from=2025-01-01&to=2025-02-28`):
  - `Timeseries_by_month`: `[("2025-01",1500,900,2), ("2025-02",1500,600,1)]`.
  - `Timeseries_by_day`: 3 phần tử, phần tử đầu key `"2025-01-10"`.
  - `Breakdown_by_category`: `[("X",2500,1000,2), ("Y",500,500,1)]`.
  - `Top_products_limit_1`: `limit=1` → đúng 1 dòng `("A",2500,1000,2)`.
  - `Rejects_unknown_dimension_and_granularity`: `dimension=tenant_id` → 400; `granularity=year` → 400; `granularity=day` với khoảng 400 ngày → 400; `limit=51` → 400.
- [ ] **Step 2: Chạy** `--filter MetricsApiTests` → FAIL (404).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** `feat(backend): metrics timeseries, breakdown and top N`

---

### Task 5: Test so khớp KPI với agent thật (tiêu chí xong của Sprint 3)

**Files:**
- Create: `backend/tests/ProfitBrain.IntegrationTests/Support/AgentContainer.cs`, `backend/tests/ProfitBrain.IntegrationTests/AgentParityTests.cs`

**Interfaces:**
- Consumes: `ApiFactory.AgentConnectionString`, `ApiFactory.AdminConnectionString` (lấy host port/db), `DatasetApi.ImportReadyAsync`, `/kpis/summary`, `/metrics/breakdown`.
- Produces:
  - `AgentContainer.RepoPath` = env `PROFITBRAIN_AGENT_REPO`, mặc định `Path.Combine(CommonDirectoryPath.GetSolutionDirectory().DirectoryPath, "..", "..", "business-analytics-agent")`.
  - `public sealed class AgentFactAttribute : FactAttribute` / `AgentTheoryAttribute : TheoryAttribute` — skip khi không có Docker **hoặc** `RepoPath/Dockerfile` không tồn tại ("Cần repo business-analytics-agent cạnh ProfitBrain hoặc PROFITBRAIN_AGENT_REPO").
  - `AgentContainer.StartAsync(string agentDatabaseUrl) -> Task<AgentContainer>` với `HttpClient Client` (BaseAddress cổng map của 8000, header `X-API-Key: test-key`); build image bằng `ImageFromDockerfileBuilder` từ `RepoPath`; container `WithExtraHost("host.docker.internal", "host-gateway")`, env `DATABASE_URL=postgresql+psycopg://profitbrain_agent:agent-role-password@host.docker.internal:<cổng map>/<db>`, `ALLOWED_TABLES=fact_sales`, `LLM_PROVIDER=fake`, `AGENT_API_KEY=test-key`; chờ `GET /health` 200.

- [ ] **Step 1: Viết test** `AgentParityTests(ApiFactory factory) : IClassFixture<ApiFactory>, IAsyncLifetime` — `InitializeAsync` (chỉ khi điều kiện của `AgentFact` thoả): import `RepoPath/data/sales.csv` (31.605 dòng, mapping 1-1 11 cột, culture `vi-VN`) cho tenant A, khởi động agent.
  - `[AgentTheory] [InlineData("2024-01-01","2025-12-31",null)] [InlineData("2025-07-01","2025-09-30",null)] [InlineData("2024-01-01","2025-12-31","Miền Trung")] Kpis_match_agent_report(from,to,region)`: `POST /report {from,to,region,scope:{tenant_id: TenantA, dataset_ids:[datasetId]}}` vs `GET /kpis/summary` → với mỗi 7 code: `Math.Abs(backend - agent) < 0.01m`.
  - `[AgentFact] Category_breakdown_matches_agent_section`: section `"Theo danh mục"` của report so với `/metrics/breakdown?dimension=category`: cùng danh sách key, revenue/gross_profit lệch < 0.01, orders bằng nhau.
- [ ] **Step 2: Chạy** `dotnet test --filter AgentParityTests` (cần repo agent ở `D:\CodeProjects\business-analytics-agent`) → PASS. Nếu lệch: so SQL hai bên, **không** sửa tolerance. Nếu timeout `WaitForVersionAsync` (30 s) với 31.605 dòng, thêm tham số `timeout` cho helper thay vì đổi mặc định.
- [ ] **Step 3: Kiểm tra skip**: đặt `PROFITBRAIN_AGENT_REPO` tới thư mục rỗng → các test báo Skipped, không Fail (CI không checkout repo agent).
- [ ] **Step 4: Commit** `test(backend): KPI parity with the AI agent /report`

---

### Task 6: Frontend — trang Dashboard

> Trước khi viết code biểu đồ phải nạp skill `dataviz`. Màu, font, thẻ theo design system Cobalt hiện có (`src/styles/tokens.css`, `components/ui`).

**Files:**
- Modify: `frontend/package.json` (`npm i recharts`)
- Create: `frontend/src/features/dashboard/types.ts`, `api.ts`, `kpiChange.ts`, `kpiCatalog.ts`, `DashboardPage.tsx`, `KpiCards.tsx`, `DashboardCharts.tsx`
- Modify: `frontend/src/components/layout/nav.ts` + `nav.test.ts`, `frontend/src/app/router.tsx`
- Test: `frontend/src/features/dashboard/kpiChange.test.ts`, `frontend/src/features/dashboard/DashboardPage.test.tsx`

**Interfaces:**
- Consumes: `apiFetch`, `PagedResult`, `RequirePermission`, `Permissions.KpiRead`, `Panel`, `PageHeader`, `EmptyState`, `Select`, `Spinner`, `formatNumber`, `formatDateOnly`; endpoint Task 3–4; `GET /datasets?pageSize=100`.
- Produces:
  - `types.ts`: `KpiCode = 'revenue'|'gross_profit'|'gross_margin_pct'|'orders'|'units'|'discount'|'avg_order_value'`; `KpiValue {code: KpiCode; value: number; previous: number}`; `KpiSummary {from; to; previousFrom; previousTo: string; kpis: KpiValue[]}`; `MetricRow {key: string|null; revenue; grossProfit; orders: number}`; `DatasetOption {id; name: string; currentVersionId: string|null; minDate: string|null; maxDate: string|null}`; `AnalyticsFilter {datasetId; from; to: string; region?: string}`.
  - `api.ts`: `dashboardKeys`, `useDatasetOptions()`, `useKpiSummary(f)`, `useTimeseries(f)`, `useBreakdown(f, dimension)`, `useTop(f)` (TanStack Query, `enabled` khi đủ filter).
  - `kpiCatalog.ts`: `KPI_CATALOG: Record<KpiCode, {label: string; format: 'currency'|'percent'|'count'}>` — nhãn: Doanh thu, Lợi nhuận gộp, Biên lợi nhuận gộp, Số đơn, Số lượng bán, Chiết khấu, Giá trị đơn trung bình.
  - `kpiChange(code: KpiCode, value: number, previous: number): {text: string; direction: 'up'|'down'|'flat'} | null` — `gross_margin_pct`: chênh lệch điểm `"+2,5 điểm"`; còn lại: `%` so với kỳ trước; `previous === 0` (trừ margin) → `null`.

Trang `/dashboard` (`RequirePermission kpi.read`), mục nav **Tổng quan** (icon `LayoutDashboard`) đứng đầu `NAV_ITEMS`. Bộ lọc lưu trên URL: `?dataset=&from=&to=&region=`; mặc định dataset đầu tiên có `currentVersionId`, `from/to` = `minDate/maxDate` của nó; danh sách khu vực lấy từ `useBreakdown(f bỏ region, 'region')`. Bố cục: 7 thẻ KPI (giá trị + `kpiChange` ▲▼), doanh thu theo tháng (line), theo danh mục và theo khu vực (bar), theo kênh (pie), top 10 sản phẩm (bar ngang hoặc bảng). Không có dataset có dữ liệu → `EmptyState` "Chưa có dữ liệu để phân tích". Lỗi 409 từ API → cùng EmptyState.

- [ ] **Step 1: Viết test lỗi** `kpiChange.test.ts`:
  ```ts
  expect(kpiChange('revenue', 3000, 400)).toEqual({ text: '+650%', direction: 'up' });
  expect(kpiChange('revenue', 300, 400)).toEqual({ text: '-25%', direction: 'down' });
  expect(kpiChange('revenue', 5, 0)).toBeNull();
  expect(kpiChange('gross_margin_pct', 50, 25)).toEqual({ text: '+25 điểm', direction: 'up' });
  expect(kpiChange('orders', 3, 3)).toEqual({ text: '0%', direction: 'flat' });
  ```
  `DashboardPage.test.tsx` (MSW `server.use`): (a) datasets có 1 dataset có dữ liệu → hiện 7 nhãn KPI và "3.000" cho doanh thu; (b) mọi dataset `currentVersionId: null` → "Chưa có dữ liệu để phân tích", không gọi `/kpis/summary`; (c) đổi khu vực → request `/kpis/summary` có `region=Nam`.
- [ ] **Step 2: Chạy** `npm run test -- dashboard` → FAIL.
- [ ] **Step 3: Implement.** Số tiền là `number` JSON — `// shortcut: number mất chính xác khi tổng ≥ 9e15, đổi API sang chuỗi nếu tenant lớn tới mức đó.`
- [ ] **Step 4: Chạy** `npm run test && npm run typecheck && npm run lint && npm run build` → xanh.
- [ ] **Step 5: Commit** `feat(frontend): fixed KPI dashboard with filters and charts`

---

### Task 7: Kiểm chứng toàn sprint và cập nhật tài liệu

**Files:**
- Modify: `backend/PROGRESS.md` (bảng sprint: Sprint 3 xong/chờ review, Sprint 4 đổi nội dung theo spec mục 9; quyết định #30–33 = P1–P4 + "script role agent chạy trong DatabaseMigrator"; chi tiết Sprint 3; câu hỏi mở về giao thức/ngôn ngữ agent → đã chốt REST+SSE, Python)
- Modify: `backend/backend-web-design.md` theo đúng danh sách mục 11 của spec
- Modify: `frontend/PROGRESS.md` (FE-4 xong; FE-5 đổi "stream SignalR, insight" → "stream SSE"), `frontend/frontend-plan.md` mục C.1 (bỏ `react-grid-layout`, `/kpis`, dashboard tuỳ chỉnh — trỏ về spec D5)
- Modify: `backend/README.md` nếu có hướng dẫn `.env` (thêm biến agent)

- [ ] **Step 1:** `cd backend && dotnet build -c Release && dotnet test` → toàn bộ pass (ghi số test vào PROGRESS.md); `dotnet ef migrations has-pending-model-changes …` → không đổi.
- [ ] **Step 2: Chạy thật**: `docker compose up -d`, chạy Identity (migrate + tạo role agent từ `.env`), Api, Worker; upload `business-analytics-agent/data/sales.csv`; mở `/dashboard` bằng Admin và Viewer: 7 thẻ có số, đổi kỳ/khu vực đổi số, biểu đồ hiện đủ; upload lại file → số cập nhật. `psql` bằng `profitbrain_agent`: `SELECT set_config(...)` bị từ chối.
- [ ] **Step 3:** Cập nhật tài liệu như danh sách Files.
- [ ] **Step 4: Commit** `docs: sprint 3 progress, design doc updates per agent-integration spec`. Dừng lại để người dùng review (theo cách làm đã thống nhất).
