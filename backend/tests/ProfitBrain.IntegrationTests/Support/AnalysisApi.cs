using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Infrastructure;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.IntegrationTests.Support;

internal static class AnalysisApi
{
    /// <summary>Endpoint analysis cần cả scope api và analysis (SPA được cấp cả hai).</summary>
    public const string Scopes = "api analysis";

    public static async Task<Guid> CreateSessionAsync(HttpClient client, Guid datasetId)
    {
        var response = await client.PostAsJsonAsync("/api/v1/analysis/sessions", new { datasetIds = new[] { datasetId } });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    public static async Task<JsonElement[]> MessagesAsync(HttpClient client, Guid sessionId)
    {
        var response = await client.GetAsync($"/api/v1/analysis/sessions/{sessionId}/messages");
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement[]>())!;
    }

    /// <summary>Owner bỏ qua RLS, query filter tắt — chỉ dùng để seed/kiểm tra dữ liệu thô.</summary>
    public static AppDbContext AdminDb(ApiFactory factory)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        DependencyInjection.ConfigureDbContext(options, factory.AdminConnectionString);
        return new AppDbContext(options.Options, new SystemTenantContext());
    }
}
