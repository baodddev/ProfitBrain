using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace ProfitBrain.IntegrationTests.Support;

internal static class DatasetApi
{
    public static async Task<Guid> CreateAsync(HttpClient client, string? name = null)
    {
        var response = await client.PostAsJsonAsync("/api/v1/datasets", new { name = name ?? $"ds-{Guid.NewGuid():N}" });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    public static Task<HttpResponseMessage> UploadAsync(HttpClient client, Guid datasetId, byte[] content, string fileName)
    {
        var form = new MultipartFormDataContent { { new ByteArrayContent(content), "file", fileName } };
        return client.PostAsync($"/api/v1/datasets/{datasetId}/uploads", form);
    }

    public static async Task<Guid> UploadOkAsync(HttpClient client, Guid datasetId, byte[] content,
        string fileName = "sales.csv")
    {
        var response = await UploadAsync(client, datasetId, content, fileName);
        response.StatusCode.Should().Be(HttpStatusCode.Accepted, await response.Content.ReadAsStringAsync());
        response.Headers.Location.Should().NotBeNull();
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("versionId").GetGuid();
    }

    /// <summary>Upload rồi chờ Ready; tạo dataset nếu chưa có, xác nhận mapping nếu Worker hỏi.</summary>
    public static async Task<(Guid DatasetId, Guid VersionId)> ImportReadyAsync(HttpClient client, byte[] csv,
        object mapping, Guid? datasetId = null, TimeSpan? timeout = null)
    {
        var id = datasetId ?? await CreateAsync(client);
        var versionId = await UploadOkAsync(client, id, csv);
        var wait = timeout ?? DefaultWait;
        var version = await WaitForVersionAsync(client, id, versionId, wait, "AwaitingMapping", "Ready", "Failed");
        if (version.GetProperty("status").GetString() == "AwaitingMapping")
        {
            (await client.PostAsJsonAsync($"/api/v1/datasets/{id}/versions/{versionId}/mapping", mapping))
                .StatusCode.Should().Be(HttpStatusCode.Accepted);
            version = await WaitForVersionAsync(client, id, versionId, wait, "Ready", "Failed");
        }
        version.GetProperty("status").GetString().Should().Be("Ready", version.ToString());
        return (id, versionId);
    }

    private static readonly TimeSpan DefaultWait = TimeSpan.FromSeconds(30);

    /// <summary>Chờ Worker đưa version tới một trong các trạng thái (tối đa 30 giây).</summary>
    public static Task<JsonElement> WaitForVersionAsync(HttpClient client, Guid datasetId, Guid versionId,
        params string[] statuses) => WaitForVersionAsync(client, datasetId, versionId, DefaultWait, statuses);

    public static async Task<JsonElement> WaitForVersionAsync(HttpClient client, Guid datasetId, Guid versionId,
        TimeSpan timeout, params string[] statuses)
    {
        JsonElement version = default;
        for (var deadline = DateTime.UtcNow + timeout; DateTime.UtcNow < deadline;)
        {
            version = await client.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{datasetId}/versions/{versionId}");
            if (statuses.Contains(version.GetProperty("status").GetString()))
                return version;
            await Task.Delay(200);
        }
        throw new TimeoutException($"Version {versionId} không tới {string.Join('/', statuses)}: {version}");
    }
}
