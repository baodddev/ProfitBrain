using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Analysis;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class QuotaTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string QuotaMessage = "Tổ chức đã dùng hết hạn mức AI hôm nay. Hạn mức được làm mới lúc 00:00.";

    private async Task<(Guid DatasetId, Guid SessionId)> SessionAsync(HttpClient client)
    {
        var (datasetId, _) = await DatasetApi.ImportReadyAsync(client, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping());
        return (datasetId, await AnalysisApi.CreateSessionAsync(client, datasetId));
    }

    [DockerFact]
    public async Task Over_quota_returns_429_without_calling_agent()
    {
        // Mỗi test class có tenant riêng nhưng quota in-memory sống theo host: dùng host riêng với hạn mức nhỏ.
        await using var limited = factory.WithWebHostBuilder(b => b.UseSetting("Quota:DailyTokensPerTenant", "100"));
        var client = limited.CreateClient();
        foreach (var (k, v) in factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin, AnalysisApi.Scopes)
                     .DefaultRequestHeaders)
            client.DefaultRequestHeaders.TryAddWithoutValidation(k, v);
        var (datasetId, sessionId) = await SessionAsync(client);

        var (first, _) = await AnalysisApi.SendAsync(client, sessionId, "Câu 1");
        first.StatusCode.Should().Be(HttpStatusCode.OK);

        var (second, _) = await AnalysisApi.SendAsync(client, sessionId, "Câu 2");
        second.StatusCode.Should().Be(HttpStatusCode.TooManyRequests, await second.Content.ReadAsStringAsync());
        second.Headers.RetryAfter!.Delta!.Value.TotalSeconds.Should().BeGreaterThan(0);
        (await second.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("title").GetString().Should().Be(QuotaMessage);

        factory.Agent.Requests.Count(r => r.Path == "/chat/stream" &&
            r.Body.GetProperty("scope").GetProperty("dataset_ids")[0].GetGuid() == datasetId).Should().Be(1);
        (await AnalysisApi.MessagesAsync(client, sessionId)).Should().HaveCount(2, "câu thứ hai bị chặn trước khi lưu");
    }

    [DockerFact]
    public async Task Completed_answer_adds_input_plus_output_tokens()
    {
        var client = factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin, AnalysisApi.Scopes);
        var (_, sessionId) = await SessionAsync(client);
        var quota = factory.Services.GetRequiredService<ITokenQuota>();
        var day = QuotaDay.Of(DateTimeOffset.UtcNow);
        var before = await quota.GetUsedAsync(ApiFactory.TenantA, day, CancellationToken.None);

        var (response, _) = await AnalysisApi.SendAsync(client, sessionId, "Có bao nhiêu đơn?");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        (await quota.GetUsedAsync(ApiFactory.TenantA, day, CancellationToken.None)).Should().Be(before + 120);
    }
}
