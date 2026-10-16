using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>/metrics/timeseries, /breakdown, /top trên dữ liệu KpiCsv.</summary>
public class MetricsApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);

    private const string Period = "from=2025-01-01&to=2025-02-28";

    [DockerFact]
    public async Task Timeseries_by_month()
    {
        var rows = await GetAsync($"timeseries?datasetId={await ImportAsync()}&{Period}&granularity=month");

        rows.Should().Equal(("2025-01", 1500m, 900m, 2), ("2025-02", 1500m, 600m, 1));
    }

    [DockerFact]
    public async Task Timeseries_by_day()
    {
        var rows = await GetAsync($"timeseries?datasetId={await ImportAsync()}&{Period}&granularity=day");

        rows.Select(r => r.Key).Should().Equal("2025-01-10", "2025-01-20", "2025-02-05");
    }

    [DockerFact]
    public async Task Breakdown_by_category()
    {
        var rows = await GetAsync($"breakdown?datasetId={await ImportAsync()}&{Period}&dimension=category");

        rows.Should().Equal(("X", 2500m, 1000m, 2), ("Y", 500m, 500m, 1));
    }

    [DockerFact]
    public async Task Top_products_limit_1()
    {
        var rows = await GetAsync($"top?datasetId={await ImportAsync()}&{Period}&limit=1");

        rows.Should().Equal(("A", 2500m, 1000m, 2));
    }

    [DockerFact]
    public async Task Rejects_unknown_dimension_and_granularity()
    {
        var datasetId = await ImportAsync();

        foreach (var query in new[]
                 {
                     $"breakdown?datasetId={datasetId}&{Period}&dimension=tenant_id",
                     $"timeseries?datasetId={datasetId}&{Period}&granularity=year",
                     $"timeseries?datasetId={datasetId}&from=2024-01-01&to=2025-02-04&granularity=day",
                     $"top?datasetId={datasetId}&{Period}&limit=51"
                 })
            (await Admin.GetAsync($"/api/v1/metrics/{query}")).StatusCode.Should().Be(HttpStatusCode.BadRequest, query);
    }

    private async Task<Guid> ImportAsync() =>
        (await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping())).DatasetId;

    private async Task<List<(string? Key, decimal Revenue, decimal GrossProfit, int Orders)>> GetAsync(string query)
    {
        var rows = await Admin.GetFromJsonAsync<JsonElement>($"/api/v1/metrics/{query}");
        return rows.EnumerateArray().Select(r => (r.GetProperty("key").GetString(), r.GetProperty("revenue").GetDecimal(),
            r.GetProperty("grossProfit").GetDecimal(), r.GetProperty("orders").GetInt32())).ToList();
    }
}
