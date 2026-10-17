using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ClosedXML.Excel;
using MassTransit;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Contracts.Reports;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Reports;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class ReportTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);
    private HttpClient Viewer => factory.ClientFor(ApiFactory.ViewerA, ApiFactory.TenantA, SystemRoles.Viewer);
    private HttpClient OtherTenant => factory.ClientFor(ApiFactory.AnalystB, ApiFactory.TenantB, SystemRoles.Analyst);

    private async Task<Guid> ReadyDatasetAsync() =>
        (await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping())).DatasetId;

    private static object Body(Guid datasetId, string from = "2025-01-01", string to = "2025-12-31") =>
        new { type = "ai_summary", from, to, datasetIds = new[] { datasetId } };

    private async Task<Guid> CreateAsync(Guid datasetId)
    {
        var response = await Admin.PostAsJsonAsync("/api/v1/reports", Body(datasetId));
        response.StatusCode.Should().Be(HttpStatusCode.Accepted, await response.Content.ReadAsStringAsync());
        var id = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        response.Headers.Location!.ToString().Should().Be($"/api/v1/reports/{id}");
        return id;
    }

    private async Task<JsonElement> WaitForStatusAsync(Guid id, string status)
    {
        var deadline = DateTime.UtcNow.AddSeconds(60);
        while (true)
        {
            var report = await Admin.GetFromJsonAsync<JsonElement>($"/api/v1/reports/{id}");
            if (report.GetProperty("status").GetString() == status)
                return report;
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"Report {id} vẫn ở {report.GetProperty("status")}, chờ {status}.");
            await Task.Delay(200);
        }
    }

    private static async Task<JsonElement[]> NotificationsAsync(HttpClient client, string type, Guid reportId) =>
        (await client.GetFromJsonAsync<JsonElement>("/api/v1/notifications")).GetProperty("items").EnumerateArray()
        .Where(n => n.GetProperty("type").GetString() == type && n.GetProperty("link").GetString() == $"/reports/{reportId}")
        .ToArray();

    [DockerFact]
    public async Task Generates_report_with_files_and_notification()
    {
        var datasetId = await ReadyDatasetAsync();
        var id = await CreateAsync(datasetId);

        var report = await WaitForStatusAsync(id, "Completed");
        report.GetProperty("result").GetProperty("kpis").GetProperty("revenue").GetDecimal().Should().Be(3000);
        report.GetProperty("datasetId").GetGuid().Should().Be(datasetId);

        var request = factory.Agent.Requests.Single(r => r.Path == "/report" &&
            r.Body.GetProperty("scope").GetProperty("dataset_ids")[0].GetGuid() == datasetId);
        request.Body.GetProperty("from").GetString().Should().Be("2025-01-01");
        request.Body.GetProperty("to").GetString().Should().Be("2025-12-31");
        request.Body.GetProperty("scope").GetProperty("tenant_id").GetGuid().Should().Be(ApiFactory.TenantA);
        request.TraceParent.Should().MatchRegex("^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$", "Worker gửi traceparent sang agent");

        var pdf = await Admin.GetAsync($"/api/v1/reports/{id}/download?format=pdf");
        pdf.StatusCode.Should().Be(HttpStatusCode.OK);
        pdf.Content.Headers.ContentType!.MediaType.Should().Be("application/pdf");
        pdf.Content.Headers.ContentDisposition!.FileName.Should().Contain("bao-cao-20250101-20251231.pdf");
        System.Text.Encoding.ASCII.GetString((await pdf.Content.ReadAsByteArrayAsync())[..4]).Should().Be("%PDF");

        var xlsx = await Admin.GetAsync($"/api/v1/reports/{id}/download?format=xlsx");
        xlsx.StatusCode.Should().Be(HttpStatusCode.OK);
        using (var workbook = new XLWorkbook(await xlsx.Content.ReadAsStreamAsync()))
            workbook.Worksheets.First().Name.Should().Be("Tổng quan");

        (await NotificationsAsync(Admin, "report.completed", id)).Should().ContainSingle();
        (await Admin.GetFromJsonAsync<JsonElement>("/api/v1/reports")).GetProperty("items").EnumerateArray()
            .Select(r => r.GetProperty("id").GetGuid()).Should().Contain(id);
    }

    [DockerFact]
    public async Task Agent_failure_retries_then_fails_report()
    {
        var datasetId = await ReadyDatasetAsync();
        factory.Agent.ScriptReport(datasetId, FakeAgent.Status(HttpStatusCode.ServiceUnavailable));

        var id = await CreateAsync(datasetId);

        var report = await WaitForStatusAsync(id, "Failed");
        report.GetProperty("error").GetString().Should().Be("Không tạo được báo cáo, vui lòng thử lại.");
        factory.Agent.ReportCallsFor(datasetId).Should().Be(3, "1 lần + 2 lần retry của MassTransit trong test");
        (await NotificationsAsync(Admin, "report.failed", id)).Should().ContainSingle();
        (await Admin.GetAsync($"/api/v1/reports/{id}/download?format=pdf")).StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    /// <summary>Agent từ chối body (400) là lỗi tất định: gọi lại chỉ tốn thêm lượt LLM, nên fail ngay.</summary>
    [DockerFact]
    public async Task Agent_rejection_fails_without_retry()
    {
        var datasetId = await ReadyDatasetAsync();
        factory.Agent.ScriptReport(datasetId, FakeAgent.Status(HttpStatusCode.BadRequest));

        var id = await CreateAsync(datasetId);

        await WaitForStatusAsync(id, "Failed");
        factory.Agent.ReportCallsFor(datasetId).Should().Be(1);
    }

    /// <summary>Không giữ transaction DB mở trong lúc chờ agent (5–30 giây): nhiều báo cáo cùng lúc sẽ cạn pool kết nối.</summary>
    [DockerFact]
    public async Task No_open_transaction_while_waiting_for_agent()
    {
        var datasetId = await ReadyDatasetAsync();
        var idleInTransaction = -1L;
        factory.Agent.ScriptReport(datasetId, async ct =>
        {
            // Transaction ngắn của outbox delivery có thể idle vài ms; chỉ transaction treo qua lời gọi agent mới idle lâu.
            await Task.Delay(1500, ct);
            await using var connection = new Npgsql.NpgsqlConnection(factory.AdminConnectionString);
            await connection.OpenAsync(ct);
            await using var command = new Npgsql.NpgsqlCommand(
                "SELECT count(*) FROM pg_stat_activity WHERE usename = @role AND state LIKE 'idle in transaction%' " +
                "AND state_change < now() - interval '1 second'",
                connection);
            command.Parameters.AddWithValue("role", ApiFactory.AppRole);
            idleInTransaction = (long)(await command.ExecuteScalarAsync(ct))!;
            return await FakeAgent.Report(FakeAgent.SampleReport)(ct);
        });

        var id = await CreateAsync(datasetId);

        await WaitForStatusAsync(id, "Completed");
        idleInTransaction.Should().Be(0);
    }

    [DockerFact]
    public async Task Redelivered_request_does_not_regenerate()
    {
        var datasetId = await ReadyDatasetAsync();
        var id = await CreateAsync(datasetId);
        await WaitForStatusAsync(id, "Completed");

        await factory.Worker!.Services.GetRequiredService<IBus>().Publish(new ReportRequested(ApiFactory.TenantA, id));
        await Task.Delay(TimeSpan.FromSeconds(2));

        factory.Agent.ReportCallsFor(datasetId).Should().Be(1);
        (await NotificationsAsync(Admin, "report.completed", id)).Should().ContainSingle();
    }

    [DockerFact]
    public async Task Validates_request()
    {
        var ready = await ReadyDatasetAsync();

        (await Admin.PostAsJsonAsync("/api/v1/reports",
                new { type = "ai_summary", from = "2025-01-01", to = "2025-12-31", datasetIds = new[] { ready, Guid.NewGuid() } }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await Admin.PostAsJsonAsync("/api/v1/reports",
                new { type = "x", from = "2025-01-01", to = "2025-12-31", datasetIds = new[] { ready } }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await Admin.PostAsJsonAsync("/api/v1/reports", Body(ready, from: "2025-12-31", to: "2025-01-01")))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await Admin.PostAsJsonAsync("/api/v1/reports", Body(await DatasetApi.CreateAsync(Admin))))
            .StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await Admin.PostAsJsonAsync("/api/v1/reports", Body(Guid.NewGuid())))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [DockerFact]
    public async Task Permissions()
    {
        var datasetId = await ReadyDatasetAsync();
        var id = await CreateAsync(datasetId);
        await WaitForStatusAsync(id, "Completed");

        (await Viewer.PostAsJsonAsync("/api/v1/reports", Body(datasetId))).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await Viewer.GetAsync("/api/v1/reports")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await Viewer.GetAsync($"/api/v1/reports/{id}")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await Viewer.GetAsync($"/api/v1/reports/{id}/download?format=pdf")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [DockerFact]
    public async Task Download_before_completed_is_409_and_other_tenant_404()
    {
        var datasetId = await ReadyDatasetAsync();
        var report = Report.Request(ApiFactory.TenantA, datasetId, ApiFactory.AdminA,
            new DateOnly(2025, 1, 1), new DateOnly(2025, 12, 31), null, DateTimeOffset.UtcNow);
        await using (var db = AnalysisApi.AdminDb(factory))
        {
            db.Reports.Add(report);
            await db.SaveChangesAsync();
        }

        var pending = await Admin.GetAsync($"/api/v1/reports/{report.Id}/download?format=pdf");
        pending.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await pending.Content.ReadAsStringAsync()).Should().Contain("Báo cáo chưa sẵn sàng.");
        (await Admin.GetAsync($"/api/v1/reports/{report.Id}/download?format=doc")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await OtherTenant.GetAsync($"/api/v1/reports/{report.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await OtherTenant.GetAsync($"/api/v1/reports/{report.Id}/download?format=pdf")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
