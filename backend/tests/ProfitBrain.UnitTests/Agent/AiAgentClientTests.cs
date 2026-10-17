using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Infrastructure.Agent;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.UnitTests.Agent;

public class AiAgentClientTests
{
    private static readonly Guid Tenant = Guid.NewGuid();
    private static readonly Guid Dataset = Guid.NewGuid();
    private readonly FakeAgent _agent = new();

    private IAiAgentClient Client(Dictionary<string, string?>? config = null)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(config ?? new()
        {
            ["Agent:BaseUrl"] = "http://agent.test",
            ["Agent:ApiKey"] = "test-key"
        }).Build();
        var services = new ServiceCollection().AddLogging().AddAiAgent(configuration);
        services.AddHttpClient<IAiAgentClient, AiAgentClient>().ConfigurePrimaryHttpMessageHandler(() => _agent);
        return services.BuildServiceProvider().GetRequiredService<IAiAgentClient>();
    }

    private Task<IAsyncEnumerable<AgentEvent>> SendAsync() => Client().StreamChatAsync(
        new AgentChatRequest("Có bao nhiêu đơn?", [new AgentTurn("user", "trước")], new AgentScope(Tenant, [Dataset])),
        CancellationToken.None);

    [Fact]
    public async Task Sends_api_key_and_snake_case_scope()
    {
        var events = new List<AgentEvent>();
        await foreach (var e in await SendAsync())
            events.Add(e);

        var request = _agent.Requests.Single();
        request.ApiKey.Should().Be("test-key");
        request.Body.GetProperty("message").GetString().Should().Be("Có bao nhiêu đơn?");
        request.Body.GetProperty("scope").GetProperty("tenant_id").GetGuid().Should().Be(Tenant);
        request.Body.GetProperty("scope").GetProperty("dataset_ids")[0].GetGuid().Should().Be(Dataset);
        request.Body.GetProperty("history")[0].GetProperty("role").GetString().Should().Be("user");
        events.Select(e => e.Name).Should().Equal("step", "token", "chart", "done");
        events[^1].Data.GetProperty("answer").GetString().Should().Be(FakeAgent.DefaultAnswer);
    }

    [Fact]
    public async Task Unauthorized_becomes_service_unavailable()
    {
        _agent.Script(Dataset, FakeAgent.Status(HttpStatusCode.Unauthorized));
        await FluentActions.Awaiting(SendAsync).Should().ThrowAsync<ServiceUnavailableException>();
    }

    [Fact]
    public async Task Bad_request_is_programming_error()
    {
        _agent.Script(Dataset, FakeAgent.Status(HttpStatusCode.BadRequest));
        await FluentActions.Awaiting(SendAsync).Should().ThrowAsync<InvalidOperationException>();
    }

    [Fact]
    public async Task Connection_failure_retries_twice_then_unavailable()
    {
        _agent.Script(Dataset, FakeAgent.Unreachable());
        await FluentActions.Awaiting(SendAsync).Should().ThrowAsync<ServiceUnavailableException>();
        _agent.CallsFor(Dataset).Should().Be(3);
    }

    [Fact]
    public async Task Server_error_is_not_retried()
    {
        _agent.Script(Dataset, FakeAgent.Status(HttpStatusCode.ServiceUnavailable));
        await FluentActions.Awaiting(SendAsync).Should().ThrowAsync<ServiceUnavailableException>();
        _agent.CallsFor(Dataset).Should().Be(1);
    }

    private Task<JsonElement> ReportAsync() => Client().ReportAsync(
        new AgentReportRequest(new DateOnly(2025, 1, 1), new DateOnly(2025, 12, 31), null, new AgentScope(Tenant, [Dataset])),
        CancellationToken.None);

    [Fact]
    public async Task Report_sends_dates_and_scope()
    {
        var report = await ReportAsync();

        var request = _agent.Requests.Single();
        request.Path.Should().Be("/report");
        request.Body.GetProperty("from").GetString().Should().Be("2025-01-01");
        request.Body.GetProperty("to").GetString().Should().Be("2025-12-31");
        request.Body.GetProperty("region").ValueKind.Should().Be(JsonValueKind.Null);
        request.Body.GetProperty("scope").GetProperty("dataset_ids")[0].GetGuid().Should().Be(Dataset);
        report.GetProperty("kpis").GetProperty("revenue").GetDecimal().Should().Be(3000);
        _agent.ReportCallsFor(Dataset).Should().Be(1);
    }

    [Fact]
    public async Task Report_llm_error_is_unavailable()
    {
        _agent.ScriptReport(Dataset, FakeAgent.Status(HttpStatusCode.BadGateway));
        await FluentActions.Awaiting(ReportAsync).Should().ThrowAsync<ServiceUnavailableException>();
        _agent.ReportCallsFor(Dataset).Should().Be(1);
    }

    [Fact]
    public async Task Report_bad_request_is_programming_error()
    {
        _agent.ScriptReport(Dataset, FakeAgent.Status(HttpStatusCode.BadRequest));
        await FluentActions.Awaiting(ReportAsync).Should().ThrowAsync<InvalidOperationException>();
    }

    [Fact]
    public void Missing_config_throws() =>
        FluentActions.Invoking(() => Client(new() { ["Agent:BaseUrl"] = "http://agent.test" }))
            .Should().Throw<InvalidOperationException>();
}
