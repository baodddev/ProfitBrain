using System.Text.Json;
using ProfitBrain.Infrastructure.Reports;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.UnitTests.Reports;

internal static class ReportJson
{
    public static AgentReport Sample() => AgentReport.Parse(JsonDocument.Parse(FakeAgent.SampleReport).RootElement);

    public static AgentReport Empty() => AgentReport.Parse(JsonDocument.Parse("""
        {"period":{"from":"2030-01-01","to":"2030-01-31","region":"Miền Trung"},
         "kpis":{"revenue":0,"gross_profit":0,"gross_margin_pct":0,"orders":0,"units":0,"discount":0,"avg_order_value":0},
         "sections":[],"summary":"Không có dữ liệu bán hàng trong khoảng thời gian này."}
        """).RootElement);

    /// <summary>Một section có cột nhãn <c>k</c> và giá trị <c>revenue</c>.</summary>
    public static ReportSection Section(string type, string title, params (string Label, decimal Value)[] rows)
    {
        var table = rows.Select(r => new Dictionary<string, object> { ["k"] = r.Label, ["revenue"] = r.Value });
        var json = JsonSerializer.Serialize(new
        {
            period = new { from = "2025-01-01", to = "2025-12-31", region = (string?)null },
            kpis = new { revenue = 1 },
            sections = new[] { new { title, table, chart = new { type, title, x = "k", y = "revenue", data = table } } },
            summary = ""
        });
        return AgentReport.Parse(JsonDocument.Parse(json).RootElement).Sections.Single();
    }
}
