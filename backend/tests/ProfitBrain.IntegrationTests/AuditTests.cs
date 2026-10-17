using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class AuditTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin, AnalysisApi.Scopes);

    private async Task<(Guid DatasetId, Guid SessionId)> SessionAsync()
    {
        var (datasetId, _) = await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping());
        return (datasetId, await AnalysisApi.CreateSessionAsync(Admin, datasetId));
    }

    private static async Task<JsonElement[]> AuditFor(HttpClient client, Guid entityId)
    {
        var response = await client.GetAsync("/api/v1/audit-logs?action=analysis.query&pageSize=100");
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("items").EnumerateArray()
            .Where(a => a.GetProperty("entityId").GetGuid() == entityId).ToArray();
    }

    [DockerFact]
    public async Task Completed_answer_writes_analysis_query_audit()
    {
        var (datasetId, sessionId) = await SessionAsync();

        var (_, events) = await AnalysisApi.SendAsync(Admin, sessionId, "Có bao nhiêu đơn?");
        var messageId = events[^1].Data.GetProperty("message_id").GetGuid();

        var audit = (await AuditFor(Admin, messageId)).Should().ContainSingle().Subject;
        audit.GetProperty("action").GetString().Should().Be("analysis.query");
        audit.GetProperty("entityType").GetString().Should().Be("analysis_message");
        audit.GetProperty("userId").GetGuid().Should().Be(ApiFactory.AdminA);
        audit.GetProperty("userEmail").GetString().Should().Be("admin@a.test");
        var metadata = audit.GetProperty("metadata");
        metadata.GetProperty("sql")[0].GetString().Should().Be("SELECT 1");
        metadata.GetProperty("dataset_ids")[0].GetGuid().Should().Be(datasetId);
        metadata.GetProperty("question").GetString().Should().Be("Có bao nhiêu đơn?");
        metadata.GetProperty("session_id").GetGuid().Should().Be(sessionId);
    }

    [DockerFact]
    public async Task Failed_answer_writes_no_audit()
    {
        var (datasetId, sessionId) = await SessionAsync();
        factory.Agent.Script(datasetId, FakeAgent.StreamError("LLM_ERROR"));

        await AnalysisApi.SendAsync(Admin, sessionId, "Câu lỗi");
        var failed = (await AnalysisApi.MessagesAsync(Admin, sessionId))[^1];
        failed.GetProperty("status").GetString().Should().Be("Failed");

        (await AuditFor(Admin, failed.GetProperty("id").GetGuid())).Should().BeEmpty();
    }

    /// <summary>Không chỉ dựa vào RLS: role bỏ qua RLS (superuser) vẫn chỉ thấy audit của tenant đang chọn.</summary>
    [DockerFact]
    public async Task Audit_query_filter_scopes_tenant_even_without_rls()
    {
        var (_, sessionId) = await SessionAsync();
        await AnalysisApi.SendAsync(Admin, sessionId, "Có bao nhiêu đơn?");

        var tenantB = new ProfitBrain.Infrastructure.Tenancy.MessageTenantContext();
        tenantB.Set(ApiFactory.TenantB);
        var options = new Microsoft.EntityFrameworkCore.DbContextOptionsBuilder<ProfitBrain.Infrastructure.Persistence.AppDbContext>();
        ProfitBrain.Infrastructure.DependencyInjection.ConfigureDbContext(options, factory.AdminConnectionString);
        await using var db = new ProfitBrain.Infrastructure.Persistence.AppDbContext(options.Options, tenantB);

        (await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.AnyAsync(
            db.AuditLogs, a => a.TenantId == ApiFactory.TenantA)).Should().BeFalse();
    }

    [DockerFact]
    public async Task Audit_requires_audit_read_and_is_tenant_scoped()
    {
        var (_, sessionId) = await SessionAsync();
        var (_, events) = await AnalysisApi.SendAsync(Admin, sessionId, "Có bao nhiêu đơn?");
        var messageId = events[^1].Data.GetProperty("message_id").GetGuid();

        var viewer = factory.ClientFor(ApiFactory.ViewerA, ApiFactory.TenantA, SystemRoles.Viewer);
        (await viewer.GetAsync("/api/v1/audit-logs")).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var otherTenant = factory.ClientFor(ApiFactory.AnalystB, ApiFactory.TenantB, SystemRoles.Admin);
        (await AuditFor(otherTenant, messageId)).Should().BeEmpty();
    }

    /// <summary>Cùng created_at: thứ tự phải cố định để phân trang không lặp hay sót bản ghi.</summary>
    [DockerFact]
    public async Task Audit_logs_with_same_timestamp_are_ordered_by_id_desc()
    {
        var action = $"test.order.{Guid.NewGuid():N}";
        var prefix = Guid.NewGuid().ToString()[..24]; // Id duy nhất mỗi lần chạy, chỉ khác nhau ở byte cuối
        var ids = Enumerable.Range(1, 3).Select(n => Guid.Parse($"{prefix}00000000000{n}")).ToArray();
        await using (var conn = new Npgsql.NpgsqlConnection(factory.AdminConnectionString))
        {
            await conn.OpenAsync();
            foreach (var id in new[] { ids[1], ids[2], ids[0] }) // chèn lộn xộn: thiếu tiebreaker thì thứ tự trả về tuỳ Postgres
            {
                await using var cmd = new Npgsql.NpgsqlCommand(
                    "INSERT INTO audit_logs (id, tenant_id, user_id, action, metadata, created_at) " +
                    "VALUES (@id, @tenant, NULL, @action, '{}'::jsonb, '2026-10-01T00:00:00Z')", conn);
                cmd.Parameters.AddWithValue("id", id);
                cmd.Parameters.AddWithValue("tenant", ApiFactory.TenantA);
                cmd.Parameters.AddWithValue("action", action);
                await cmd.ExecuteNonQueryAsync();
            }
        }

        var response = await Admin.GetAsync($"/api/v1/audit-logs?action={action}");
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("items").EnumerateArray()
            .Select(a => a.GetProperty("id").GetGuid()).Should().Equal(ids.Reverse());
    }
}
