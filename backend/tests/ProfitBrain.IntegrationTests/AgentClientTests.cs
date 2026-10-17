using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Infrastructure.Agent;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>AiAgentClient với agent thật (LLM giả) trên Postgres của test: hợp đồng SSE và scope khớp hai bên.</summary>
public class AgentClientTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);

    [AgentFact]
    public async Task Streams_events_from_real_agent()
    {
        var (datasetId, _) = await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping());
        await using var agent = await AgentContainer.StartAsync(factory.AgentConnectionString);

        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Agent:BaseUrl"] = agent.BaseAddress.ToString(),
            ["Agent:ApiKey"] = AgentContainer.ApiKey
        }).Build();
        var client = new ServiceCollection().AddLogging().AddAiAgent(configuration).BuildServiceProvider()
            .GetRequiredService<IAiAgentClient>();

        var events = new List<AgentEvent>();
        await foreach (var e in await client.StreamChatAsync(
                           new AgentChatRequest("Có bao nhiêu đơn?", [], new AgentScope(ApiFactory.TenantA, [datasetId])),
                           CancellationToken.None))
            events.Add(e);

        events.Should().Contain(e => e.Name == "step" && e.Data.GetProperty("sql").GetString()!.Contains("COUNT(*)"));
        var done = events[^1];
        done.Name.Should().Be("done", string.Join(", ", events.Select(e => $"{e.Name}:{e.Data}")));
        var answer = done.Data.GetProperty("answer").GetString();
        answer.Should().StartWith("Theo dữ liệu").And.Contain("4");
        (await client.IsHealthyAsync(CancellationToken.None)).Should().BeTrue();
    }
}
