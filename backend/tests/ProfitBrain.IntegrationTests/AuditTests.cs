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
}
