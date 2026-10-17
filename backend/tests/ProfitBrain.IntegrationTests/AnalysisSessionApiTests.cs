using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ProfitBrain.Domain.Analysis;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class AnalysisSessionApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin, AnalysisApi.Scopes);
    private HttpClient Viewer => factory.ClientFor(ApiFactory.ViewerA, ApiFactory.TenantA, SystemRoles.Viewer, AnalysisApi.Scopes);
    private HttpClient OtherTenant => factory.ClientFor(ApiFactory.AnalystB, ApiFactory.TenantB, SystemRoles.Analyst, AnalysisApi.Scopes);

    private async Task<Guid> ReadyDatasetAsync() =>
        (await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping())).DatasetId;

    [DockerFact]
    public async Task Create_list_and_delete_session()
    {
        var datasetId = await ReadyDatasetAsync();

        var created = await Admin.PostAsJsonAsync("/api/v1/analysis/sessions", new { datasetIds = new[] { datasetId } });
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync());
        var session = await created.Content.ReadFromJsonAsync<JsonElement>();
        var id = session.GetProperty("id").GetGuid();
        session.GetProperty("title").GetString().Should().StartWith("Phân tích ");
        session.GetProperty("datasetIds").EnumerateArray().Select(x => x.GetGuid()).Should().Equal(datasetId);

        (await ListIdsAsync(Admin)).Should().Contain(id);
        (await Admin.DeleteAsync($"/api/v1/analysis/sessions/{id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await ListIdsAsync(Admin)).Should().NotContain(id);
        (await Admin.GetAsync($"/api/v1/analysis/sessions/{id}/messages")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [DockerFact]
    public async Task Create_requires_exactly_one_ready_dataset()
    {
        var ready = await ReadyDatasetAsync();

        var empty = await Admin.PostAsJsonAsync("/api/v1/analysis/sessions", new { datasetIds = Array.Empty<Guid>() });
        empty.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await empty.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors").TryGetProperty("datasetIds", out _)
            .Should().BeTrue();
        (await Admin.PostAsJsonAsync("/api/v1/analysis/sessions", new { datasetIds = new[] { ready, Guid.NewGuid() } }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await Admin.PostAsJsonAsync("/api/v1/analysis/sessions", new { datasetIds = new[] { await DatasetApi.CreateAsync(Admin) } }))
            .StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await Admin.PostAsJsonAsync("/api/v1/analysis/sessions", new { datasetIds = new[] { Guid.NewGuid() } }))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [DockerFact]
    public async Task Other_user_cannot_touch_session()
    {
        var id = await AnalysisApi.CreateSessionAsync(Admin, await ReadyDatasetAsync());

        foreach (var client in new[] { Viewer, OtherTenant })
        {
            (await client.GetAsync($"/api/v1/analysis/sessions/{id}/messages")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await client.DeleteAsync($"/api/v1/analysis/sessions/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await client.PostAsJsonAsync($"/api/v1/analysis/sessions/{id}/messages", new { content = "hỏi" }))
                .StatusCode.Should().BeOneOf(HttpStatusCode.NotFound, HttpStatusCode.MethodNotAllowed);
        }
        (await ListIdsAsync(Viewer)).Should().NotContain(id);
    }

    [DockerFact]
    public async Task Requires_analysis_scope()
    {
        var apiOnly = factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin, "api");
        (await apiOnly.GetAsync("/api/v1/analysis/sessions")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [DockerFact]
    public async Task Feedback_only_on_completed_answer()
    {
        var id = await AnalysisApi.CreateSessionAsync(Admin, await ReadyDatasetAsync());
        var now = DateTimeOffset.UtcNow;
        var question = AnalysisMessage.User(ApiFactory.TenantA, id, "hỏi", now);
        var answer = AnalysisMessage.AssistantPending(ApiFactory.TenantA, id, now);
        answer.Complete("đáp", """{"charts":[],"sql":[]}""", 1, 1, 1, now);
        await using (var db = AnalysisApi.AdminDb(factory))
        {
            db.AnalysisMessages.AddRange(question, answer);
            await db.SaveChangesAsync();
        }

        (await Admin.PostAsJsonAsync($"/api/v1/analysis/messages/{answer.Id}/feedback", new { value = 1 }))
            .StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await AnalysisApi.MessagesAsync(Admin, id)).Single(m => m.GetProperty("id").GetGuid() == answer.Id)
            .GetProperty("feedback").GetInt16().Should().Be(1);
        (await Admin.PostAsJsonAsync($"/api/v1/analysis/messages/{question.Id}/feedback", new { value = 1 }))
            .StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await Admin.PostAsJsonAsync($"/api/v1/analysis/messages/{answer.Id}/feedback", new { value = 5 }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await Viewer.PostAsJsonAsync($"/api/v1/analysis/messages/{answer.Id}/feedback", new { value = 1 }))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [DockerFact]
    public async Task Stale_streaming_message_shows_failed()
    {
        var id = await AnalysisApi.CreateSessionAsync(Admin, await ReadyDatasetAsync());
        await using (var db = AnalysisApi.AdminDb(factory))
        {
            db.AnalysisMessages.Add(AnalysisMessage.AssistantPending(ApiFactory.TenantA, id, DateTimeOffset.UtcNow.AddMinutes(-6)));
            await db.SaveChangesAsync();
        }

        var message = (await AnalysisApi.MessagesAsync(Admin, id)).Single();
        message.GetProperty("status").GetString().Should().Be("Failed");
        message.GetProperty("errorCode").GetString().Should().Be("TIMEOUT");
    }

    private static async Task<List<Guid>> ListIdsAsync(HttpClient client)
    {
        var page = await client.GetFromJsonAsync<JsonElement>("/api/v1/analysis/sessions?pageSize=100");
        return page.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("id").GetGuid()).ToList();
    }
}
