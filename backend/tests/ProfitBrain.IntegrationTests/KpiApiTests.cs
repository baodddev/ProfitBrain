using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>GET /kpis/summary trên dữ liệu KpiCsv (số liệu tính tay, xem DatasetTestFiles).</summary>
public class KpiApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);
    private HttpClient Viewer => factory.ClientFor(ApiFactory.ViewerA, ApiFactory.TenantA, SystemRoles.Viewer);
    private HttpClient OtherTenant => factory.ClientFor(ApiFactory.AnalystB, ApiFactory.TenantB, SystemRoles.Analyst);

    private const string Period = "from=2025-01-01&to=2025-02-28";

    [DockerFact]
    public async Task Summary_returns_seven_kpis_with_previous_period()
    {
        var datasetId = await ImportAsync();

        var summary = await Admin.GetFromJsonAsync<JsonElement>($"/api/v1/kpis/summary?datasetId={datasetId}&{Period}");

        summary.GetProperty("previousFrom").GetString().Should().Be("2024-11-03");
        summary.GetProperty("previousTo").GetString().Should().Be("2024-12-31");
        Kpis(summary).Should().Equal(new Dictionary<string, (decimal, decimal)>
        {
            ["revenue"] = (3000m, 400m),
            ["gross_profit"] = (1500m, 100m),
            ["gross_margin_pct"] = (50m, 25m),
            ["orders"] = (3m, 1m),
            ["units"] = (6m, 1m),
            ["discount"] = (30m, 0m),
            ["avg_order_value"] = (1000m, 400m)
        });
        summary.GetProperty("kpis").EnumerateArray().Select(k => k.GetProperty("code").GetString())
            .Should().Equal("revenue", "gross_profit", "gross_margin_pct", "orders", "units", "discount", "avg_order_value");
    }

    [DockerFact]
    public async Task Summary_filters_by_region()
    {
        var datasetId = await ImportAsync();

        var kpis = Kpis(await Admin.GetFromJsonAsync<JsonElement>(
            $"/api/v1/kpis/summary?datasetId={datasetId}&{Period}&region=Nam"));

        kpis["revenue"].Value.Should().Be(2000m);
        kpis["gross_profit"].Value.Should().Be(1100m);
        kpis["orders"].Value.Should().Be(2m);
        kpis["gross_margin_pct"].Value.Should().Be(55m);
    }

    [DockerFact]
    public async Task Summary_reflects_new_version_without_cache_invalidation()
    {
        var datasetId = await ImportAsync();
        var url = $"/api/v1/kpis/summary?datasetId={datasetId}&{Period}";
        Kpis(await Admin.GetFromJsonAsync<JsonElement>(url))["revenue"].Value.Should().Be(3000m);

        await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsvV2(), DatasetTestFiles.KpiMapping(), datasetId);

        Kpis(await Admin.GetFromJsonAsync<JsonElement>(url))["revenue"].Value.Should().Be(700m);
    }

    [DockerFact]
    public async Task Summary_of_other_tenant_dataset_is_404()
    {
        var datasetId = await ImportAsync();

        var response = await OtherTenant.GetAsync($"/api/v1/kpis/summary?datasetId={datasetId}&{Period}");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [DockerFact]
    public async Task Summary_of_dataset_without_data_is_409()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);

        var response = await Admin.GetAsync($"/api/v1/kpis/summary?datasetId={datasetId}&{Period}");

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [DockerFact]
    public async Task Summary_validates_range_and_allows_viewer()
    {
        var datasetId = await ImportAsync();

        var bad = await Admin.GetAsync($"/api/v1/kpis/summary?datasetId={datasetId}&from=2025-03-01&to=2025-01-01");
        bad.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await bad.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors").TryGetProperty("from", out _)
            .Should().BeTrue();

        (await Viewer.GetAsync($"/api/v1/kpis/summary?datasetId={datasetId}&{Period}")).StatusCode
            .Should().Be(HttpStatusCode.OK);
    }

    private async Task<Guid> ImportAsync() =>
        (await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping())).DatasetId;

    private static Dictionary<string, (decimal Value, decimal Previous)> Kpis(JsonElement summary) =>
        summary.GetProperty("kpis").EnumerateArray().ToDictionary(
            k => k.GetProperty("code").GetString()!,
            k => (k.GetProperty("value").GetDecimal(), k.GetProperty("previous").GetDecimal()));
}
