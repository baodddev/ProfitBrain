using System.Net;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class TracePropagationTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string TraceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    private const string CallerSpan = "00f067aa0ba902b7";

    private async Task<(Guid DatasetId, string? TraceParent)> ChatAsync(string traceparent)
    {
        var client = factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin, AnalysisApi.Scopes);
        var (datasetId, _) = await DatasetApi.ImportReadyAsync(client, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping());
        var sessionId = await AnalysisApi.CreateSessionAsync(client, datasetId);
        client.DefaultRequestHeaders.TryAddWithoutValidation("traceparent", traceparent);

        var (response, _) = await AnalysisApi.SendAsync(client, sessionId, "Có bao nhiêu đơn?");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var request = factory.Agent.Requests.Single(r => r.Path == "/chat/stream" &&
            r.Body.GetProperty("scope").GetProperty("dataset_ids")[0].GetGuid() == datasetId);
        return (datasetId, request.TraceParent);
    }

    [DockerFact]
    public async Task Chat_request_carries_callers_trace_id_to_agent()
    {
        var (_, traceparent) = await ChatAsync($"00-{TraceId}-{CallerSpan}-01");

        traceparent.Should().StartWith($"00-{TraceId}-");
        traceparent.Should().NotContain(CallerSpan, "agent nhận span của API, không phải span của client");
    }

    [DockerFact]
    public async Task Invalid_traceparent_starts_new_trace()
    {
        var (_, traceparent) = await ChatAsync("rác");

        traceparent.Should().MatchRegex("^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$");
    }
}
