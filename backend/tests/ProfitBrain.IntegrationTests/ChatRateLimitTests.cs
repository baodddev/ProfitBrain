using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class ChatRateLimitTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string TooFast = "Bạn gửi câu hỏi quá nhanh. Vui lòng thử lại sau ít phút.";

    /// <summary>Host riêng với hạn mức 2 câu/phút; client mang header xác thực giống <see cref="ApiFactory.ClientFor"/>.</summary>
    private static HttpClient Client(WebApplicationFactory<Program> host, ApiFactory factory, Guid user, string roles)
    {
        var client = host.CreateClient();
        foreach (var (k, v) in factory.ClientFor(user, ApiFactory.TenantA, roles, AnalysisApi.Scopes).DefaultRequestHeaders)
            client.DefaultRequestHeaders.TryAddWithoutValidation(k, v);
        return client;
    }

    private async Task<(WebApplicationFactory<Program> Host, HttpClient Admin, Guid DatasetId, Guid SessionId)> SetupAsync()
    {
        var host = factory.WithWebHostBuilder(b => b.UseSetting("RateLimiting:ChatPerMinute", "2"));
        var admin = Client(host, factory, ApiFactory.AdminA, SystemRoles.Admin);
        var (datasetId, _) = await DatasetApi.ImportReadyAsync(admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping());
        return (host, admin, datasetId, await AnalysisApi.CreateSessionAsync(admin, datasetId));
    }

    private static async Task<HttpResponseMessage> UseUpAsync(HttpClient client, Guid sessionId)
    {
        (await AnalysisApi.SendAsync(client, sessionId, "Câu 1")).Response.StatusCode.Should().Be(HttpStatusCode.OK);
        (await AnalysisApi.SendAsync(client, sessionId, "Câu 2")).Response.StatusCode.Should().Be(HttpStatusCode.OK);
        return (await AnalysisApi.SendAsync(client, sessionId, "Câu 3")).Response;
    }

    [DockerFact]
    public async Task Third_message_within_a_minute_is_429()
    {
        var (host, admin, datasetId, sessionId) = await SetupAsync();
        await using var _ = host;

        var third = await UseUpAsync(admin, sessionId);

        third.StatusCode.Should().Be(HttpStatusCode.TooManyRequests);
        third.Headers.RetryAfter!.Delta!.Value.TotalSeconds.Should().BeGreaterThan(0);
        (await third.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("title").GetString().Should().Be(TooFast);
        factory.Agent.Requests.Count(r => r.Path == "/chat/stream" &&
            r.Body.GetProperty("scope").GetProperty("dataset_ids")[0].GetGuid() == datasetId).Should().Be(2);
    }

    [DockerFact]
    public async Task Rate_limit_is_per_user()
    {
        var (host, admin, datasetId, sessionId) = await SetupAsync();
        await using var _ = host;
        (await UseUpAsync(admin, sessionId)).StatusCode.Should().Be(HttpStatusCode.TooManyRequests);

        var viewer = Client(host, factory, ApiFactory.ViewerA, SystemRoles.Viewer);
        var viewerSession = await AnalysisApi.CreateSessionAsync(viewer, datasetId);
        (await AnalysisApi.SendAsync(viewer, viewerSession, "Câu của người khác")).Response.StatusCode
            .Should().Be(HttpStatusCode.OK);
    }

    [DockerFact]
    public async Task Other_endpoints_are_not_limited()
    {
        var (host, admin, _, sessionId) = await SetupAsync();
        await using var _host = host;
        (await UseUpAsync(admin, sessionId)).StatusCode.Should().Be(HttpStatusCode.TooManyRequests);

        (await admin.GetAsync("/api/v1/analysis/sessions")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    /// <summary>SPA khác origin: thiếu expose thì <c>fetch</c> không đọc được Retry-After để báo thời gian chờ.</summary>
    [DockerFact]
    public async Task Cors_exposes_retry_after()
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/me");
        request.Headers.Add("Origin", "http://localhost:5173");
        var response = await factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin).SendAsync(request);

        response.Headers.GetValues("Access-Control-Expose-Headers")
            .SelectMany(v => v.Split(',', StringSplitOptions.TrimEntries))
            .Should().Contain("Retry-After");
    }
}
