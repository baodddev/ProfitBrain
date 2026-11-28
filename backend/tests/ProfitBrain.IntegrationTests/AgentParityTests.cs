using System.Net.Http.Json;
using System.Text.Json;
using ClosedXML.Excel;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Infrastructure.Reports;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>
/// Tiêu chí xong của Sprint 3: KPI dashboard (backend) khớp KPI trong POST /report của AI Agent thật
/// trên dataset mẫu sales.csv của agent, sai lệch dưới 0,01. Hai bên cùng đọc current_sales.
/// </summary>
public class AgentParityTests(ApiFactory factory) : IClassFixture<ApiFactory>, IAsyncLifetime
{
    private static readonly string[] KpiCodes =
        ["revenue", "gross_profit", "gross_margin_pct", "orders", "units", "discount", "avg_order_value"];

    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);
    private AgentContainer? _agent;
    private Guid _datasetId;

    public async Task InitializeAsync()
    {
        if (!AgentContainer.IsAvailable)
            return;

        _agent = await AgentContainer.StartAsync(factory.AgentConnectionString);
        // agent/data/ bị gitignore; Dockerfile của agent sinh sales.csv lúc build (RUN python setup_db.py, seed cố định).
        var csv = await _agent.ReadFileAsync("/srv/data/sales.csv");
        var columns = new[]
        {
            "txn_date", "product_code", "product_name", "category", "region", "channel", "customer_segment",
            "quantity", "revenue", "cost", "discount"
        };
        var mapping = new
        {
            culture = "vi-VN",
            dateFormat = (string?)null,
            columns = columns.ToDictionary(c => c, c => c),
            extraColumns = Array.Empty<string>()
        };
        (_datasetId, _) = await DatasetApi.ImportReadyAsync(Admin, csv, mapping, timeout: TimeSpan.FromMinutes(3));
    }

    public async Task DisposeAsync()
    {
        if (_agent is not null)
            await _agent.DisposeAsync();
    }

    [AgentTheory]
    [InlineData("2024-01-01", "2025-12-31", null)]
    [InlineData("2025-07-01", "2025-09-30", null)]
    [InlineData("2024-01-01", "2025-12-31", "Miền Trung")]
    public async Task Kpis_match_agent_report(string from, string to, string? region)
    {
        var report = await ReportAsync(from, to, region);
        var regionQuery = region is null ? "" : $"&region={Uri.EscapeDataString(region)}";
        var summary = await Admin.GetFromJsonAsync<JsonElement>(
            $"/api/v1/kpis/summary?datasetId={_datasetId}&from={from}&to={to}{regionQuery}");

        var ours = summary.GetProperty("kpis").EnumerateArray()
            .ToDictionary(k => k.GetProperty("code").GetString()!, k => k.GetProperty("value").GetDecimal());
        var agent = report.GetProperty("kpis");

        ours["orders"].Should().BeGreaterThan(0, "kỳ kiểm tra phải có dữ liệu");
        foreach (var code in KpiCodes)
            Math.Abs(ours[code] - agent.GetProperty(code).GetDecimal()).Should().BeLessThan(0.01m, code);
    }

    [AgentFact]
    public async Task Category_breakdown_matches_agent_section()
    {
        var report = await ReportAsync("2024-01-01", "2025-12-31", null);
        var section = report.GetProperty("sections").EnumerateArray()
            .Single(s => s.GetProperty("title").GetString() == "Theo danh mục").GetProperty("table");
        var ours = await Admin.GetFromJsonAsync<JsonElement>(
            $"/api/v1/metrics/breakdown?datasetId={_datasetId}&from=2024-01-01&to=2025-12-31&dimension=category");

        var expected = section.EnumerateArray().ToDictionary(r => r.GetProperty("category").GetString()!);
        var actual = ours.EnumerateArray().ToDictionary(r => r.GetProperty("key").GetString()!);
        actual.Keys.Should().BeEquivalentTo(expected.Keys);
        foreach (var (key, row) in actual)
        {
            Math.Abs(row.GetProperty("revenue").GetDecimal() - expected[key].GetProperty("revenue").GetDecimal())
                .Should().BeLessThan(0.01m, key);
            Math.Abs(row.GetProperty("grossProfit").GetDecimal() - expected[key].GetProperty("gross_profit").GetDecimal())
                .Should().BeLessThan(0.01m, key);
            row.GetProperty("orders").GetInt32().Should().Be(expected[key].GetProperty("orders").GetInt32(), key);
        }
    }

    /// <summary>Tiêu chí xong của Sprint 5: báo cáo năm 2025 của dataset mẫu đủ 6 section, PDF/Excel render được.</summary>
    [AgentFact]
    public async Task Report_2025_has_six_sections_and_renders()
    {
        var report = await ReportAsync("2025-01-01", "2025-12-31", null);

        report.GetProperty("sections").EnumerateArray().Select(s => s.GetProperty("title").GetString()).Should().Equal(
            "Theo danh mục", "Theo khu vực", "Theo kênh bán", "Theo phân khúc khách hàng", "Top 10 sản phẩm",
            "Doanh thu theo tháng");

        var parsed = AgentReport.Parse(report);
        var pdf = ReportPdfRenderer.Render(parsed, "sales");
        System.Text.Encoding.ASCII.GetString(pdf[..4]).Should().Be("%PDF");
        using var workbook = new XLWorkbook(new MemoryStream(ReportExcelRenderer.Render(parsed, "sales")));
        workbook.Worksheets.Should().HaveCount(7);
    }

    private async Task<JsonElement> ReportAsync(string from, string to, string? region)
    {
        var response = await _agent!.Client.PostAsJsonAsync("/report", new
        {
            from,
            to,
            region,
            scope = new { tenant_id = ApiFactory.TenantA, dataset_ids = new[] { _datasetId } }
        });
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}
