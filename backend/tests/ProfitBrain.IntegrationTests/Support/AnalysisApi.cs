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

    /// <summary>Gửi câu hỏi, đọc hết luồng SSE (hoặc ProblemDetails khi lỗi trước stream).</summary>
    public static async Task<(HttpResponseMessage Response, List<(string Event, JsonElement Data)> Events)> SendAsync(
        HttpClient client, Guid sessionId, string content, CancellationToken ct = default)
    {
        var response = await client.PostAsJsonAsync($"/api/v1/analysis/sessions/{sessionId}/messages", new { content }, ct);
        var events = new List<(string, JsonElement)>();
        if (response.Content.Headers.ContentType?.MediaType != "text/event-stream")
            return (response, events);

        var text = await response.Content.ReadAsStringAsync(ct);
        foreach (var block in text.Split("\n\n", StringSplitOptions.RemoveEmptyEntries))
        {
            var lines = block.Split('\n');
            var name = lines.Single(l => l.StartsWith("event: "))["event: ".Length..];
            var data = lines.Single(l => l.StartsWith("data: "))["data: ".Length..];
            events.Add((name, JsonDocument.Parse(data).RootElement.Clone()));
        }
        return (response, events);
    }

    /// <summary>Owner bỏ qua RLS, query filter tắt — chỉ dùng để seed/kiểm tra dữ liệu thô.</summary>
    public static AppDbContext AdminDb(ApiFactory factory)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        DependencyInjection.ConfigureDbContext(options, factory.AdminConnectionString);
        return new AppDbContext(options.Options, new SystemTenantContext());
    }
}
