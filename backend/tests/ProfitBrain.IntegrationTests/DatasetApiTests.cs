using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class DatasetApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);
    private HttpClient Viewer => factory.ClientFor(ApiFactory.ViewerA, ApiFactory.TenantA, SystemRoles.Viewer);
    private HttpClient OtherTenant => factory.ClientFor(ApiFactory.AnalystB, ApiFactory.TenantB, SystemRoles.Analyst);

    [DockerFact]
    public async Task Viewer_can_read_but_not_write()
    {
        var id = await DatasetApi.CreateAsync(Admin);

        (await Viewer.GetAsync($"/api/v1/datasets/{id}")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await Viewer.GetAsync("/api/v1/datasets")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await Viewer.PostAsJsonAsync("/api/v1/datasets", new { name = "x" })).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await Viewer.DeleteAsync($"/api/v1/datasets/{id}")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [DockerFact]
    public async Task Other_tenant_gets_not_found()
    {
        var id = await DatasetApi.CreateAsync(Admin);

        (await OtherTenant.GetAsync($"/api/v1/datasets/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await OtherTenant.DeleteAsync($"/api/v1/datasets/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [DockerFact]
    public async Task Duplicate_name_is_conflict_problem_details()
    {
        var name = $"dup-{Guid.NewGuid():N}";
        await DatasetApi.CreateAsync(Admin, name);

        var response = await Admin.PostAsJsonAsync("/api/v1/datasets", new { name });

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
    }

    [DockerFact]
    public async Task Invalid_schema_returns_field_errors()
    {
        var id = await DatasetApi.CreateAsync(Admin);

        var response = await Admin.PutAsJsonAsync($"/api/v1/datasets/{id}/schema",
            new { culture = "vi-VN", columns = new Dictionary<string, string> { ["txn_date"] = "Ngày" } });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        problem.GetProperty("errors").TryGetProperty("columns.revenue", out _).Should().BeTrue(problem.ToString());
    }

    [DockerFact]
    public async Task Valid_schema_is_saved()
    {
        var id = await DatasetApi.CreateAsync(Admin);

        (await Admin.PutAsJsonAsync($"/api/v1/datasets/{id}/schema", new
        {
            culture = "vi-VN",
            columns = new Dictionary<string, string> { ["txn_date"] = "Ngày", ["revenue"] = "Doanh thu" }
        })).StatusCode.Should().Be(HttpStatusCode.NoContent);

        var dataset = await Admin.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{id}");
        dataset.GetProperty("schema").GetProperty("columns").GetProperty("revenue").GetString().Should().Be("Doanh thu");
    }

    [DockerFact]
    public async Task Fields_endpoint_lists_standard_fields()
    {
        var fields = await Viewer.GetFromJsonAsync<JsonElement>("/api/v1/datasets/fields");

        fields.EnumerateArray().Select(f => f.GetProperty("key").GetString()).Should().Contain(["txn_date", "revenue"]);
        fields[0].GetProperty("type").GetString().Should().Be("Date");
    }
}
