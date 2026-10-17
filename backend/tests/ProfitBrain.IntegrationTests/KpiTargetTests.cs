using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using MassTransit;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Contracts.Alerts;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Notifications;
using ProfitBrain.Infrastructure.Alerts;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>KpiCsv: tháng 1/2025 có doanh thu 1000 (ngày 10) + 500 (ngày 20), 1 dòng tháng 2.</summary>
public class KpiTargetTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);
    private HttpClient Viewer => factory.ClientFor(ApiFactory.ViewerA, ApiFactory.TenantA, SystemRoles.Viewer);

    private async Task<Guid> ReadyDatasetAsync() =>
        (await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping())).DatasetId;

    private async Task<JsonElement> PutAsync(Guid datasetId, string month, string kpiCode, decimal target)
    {
        var response = await Admin.PutAsJsonAsync("/api/v1/kpi-targets", new { datasetId, month, kpiCode, target });
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private Task PublishAsync(DateOnly today) =>
        factory.Worker!.Services.GetRequiredService<IBus>().Publish(new AlertEvaluationRequested(ApiFactory.TenantA, today));

    private async Task<List<Notification>> AlertsAsync(Guid datasetId)
    {
        await using var db = AnalysisApi.AdminDb(factory);
        return await db.Notifications.Where(n => n.Type == NotificationTypes.KpiAlert && n.Link == $"/dashboard?dataset={datasetId}")
            .OrderBy(n => n.CreatedAt).ToListAsync();
    }

    private async Task<List<Notification>> WaitForAlertsAsync(Guid datasetId, int count)
    {
        var deadline = DateTime.UtcNow.AddSeconds(10);
        while (true)
        {
            var alerts = await AlertsAsync(datasetId);
            if (alerts.Count >= count || DateTime.UtcNow > deadline)
                return alerts;
            await Task.Delay(200);
        }
    }

    [DockerFact]
    public async Task Upsert_list_delete()
    {
        var datasetId = await ReadyDatasetAsync();
        await PutAsync(datasetId, "2025-01-01", "revenue", 1000);
        var updated = await PutAsync(datasetId, "2025-01-01", "revenue", 2000);
        await PutAsync(datasetId, "2025-01-01", "orders", 50);

        var list = await Admin.GetFromJsonAsync<JsonElement[]>($"/api/v1/kpi-targets?datasetId={datasetId}&month=2025-01-01");
        list!.Should().HaveCount(2);
        list!.Single(t => t.GetProperty("kpiCode").GetString() == "revenue").GetProperty("target").GetDecimal().Should().Be(2000);
        (await Viewer.GetAsync($"/api/v1/kpi-targets?datasetId={datasetId}&month=2025-01-01")).StatusCode.Should().Be(HttpStatusCode.OK);

        var id = updated.GetProperty("id").GetGuid();
        (await Admin.DeleteAsync($"/api/v1/kpi-targets/{id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await Admin.DeleteAsync($"/api/v1/kpi-targets/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Admin.GetFromJsonAsync<JsonElement[]>($"/api/v1/kpi-targets?datasetId={datasetId}&month=2025-01-01"))!
            .Should().ContainSingle();
    }

    [DockerFact]
    public async Task Validation_and_permissions()
    {
        var datasetId = await ReadyDatasetAsync();
        async Task<HttpStatusCode> Put(HttpClient client, object body) =>
            (await client.PutAsJsonAsync("/api/v1/kpi-targets", body)).StatusCode;

        (await Put(Admin, new { datasetId, month = "2025-01-15", kpiCode = "revenue", target = 1 })).Should().Be(HttpStatusCode.BadRequest);
        (await Put(Admin, new { datasetId, month = "2025-01-01", kpiCode = "gross_margin_pct", target = 1 })).Should().Be(HttpStatusCode.BadRequest);
        (await Put(Admin, new { datasetId, month = "2025-01-01", kpiCode = "revenue", target = 0 })).Should().Be(HttpStatusCode.BadRequest);
        (await Put(Admin, new { datasetId = Guid.NewGuid(), month = "2025-01-01", kpiCode = "revenue", target = 1 })).Should().Be(HttpStatusCode.NotFound);
        (await Put(Viewer, new { datasetId, month = "2025-01-01", kpiCode = "revenue", target = 1 })).Should().Be(HttpStatusCode.Forbidden);
    }

    [DockerFact]
    public async Task Alert_fires_when_behind_pace()
    {
        var datasetId = await ReadyDatasetAsync();
        await PutAsync(datasetId, "2025-01-01", "revenue", 10000);

        await PublishAsync(new DateOnly(2025, 1, 21));

        var alert = (await WaitForAlertsAsync(datasetId, 1)).Should().ContainSingle().Subject;
        alert.UserId.Should().Be(ApiFactory.AdminA);
        alert.Title.Should().Be("KPI chậm tiến độ: Doanh thu");
        alert.Body.Should().Contain("01/2025").And.Contain("1.500").And.Contain("6.452").And.Contain("10.000");
    }

    [DockerFact]
    public async Task No_alert_when_on_pace()
    {
        var datasetId = await ReadyDatasetAsync();
        await PutAsync(datasetId, "2025-01-01", "revenue", 2000);

        await PublishAsync(new DateOnly(2025, 1, 21));
        await Task.Delay(TimeSpan.FromSeconds(2));

        (await AlertsAsync(datasetId)).Should().BeEmpty();
    }

    [DockerFact]
    public async Task Alert_fires_once_per_day()
    {
        var datasetId = await ReadyDatasetAsync();
        await PutAsync(datasetId, "2025-01-01", "orders", 100);

        await PublishAsync(new DateOnly(2025, 1, 21));
        await WaitForAlertsAsync(datasetId, 1);
        await PublishAsync(new DateOnly(2025, 1, 21));
        await Task.Delay(TimeSpan.FromSeconds(2));
        (await AlertsAsync(datasetId)).Should().HaveCount(1);

        await PublishAsync(new DateOnly(2025, 1, 22));
        (await WaitForAlertsAsync(datasetId, 2)).Should().HaveCount(2);
    }

    [DockerFact]
    public async Task Scheduler_publishes_for_each_tenant()
    {
        var today = DateOnly.FromDateTime(DateTime.Now);
        if (today.Day == 1)
            return; // ngày 1 chưa có ngày trọn nào để so tiến độ

        var datasetId = await ReadyDatasetAsync();
        await PutAsync(datasetId, new DateOnly(today.Year, today.Month, 1).ToString("yyyy-MM-dd"), "revenue", 1_000_000_000);

        await factory.Worker!.Services.GetRequiredService<AlertScheduler>().RunOnceAsync(CancellationToken.None);

        (await WaitForAlertsAsync(datasetId, 1)).Should().ContainSingle();
    }
}
