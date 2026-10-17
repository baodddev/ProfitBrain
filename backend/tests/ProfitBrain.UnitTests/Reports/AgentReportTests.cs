using System.Text.Json;
using ProfitBrain.Infrastructure.Reports;

namespace ProfitBrain.UnitTests.Reports;

public class AgentReportTests
{
    /// <summary>jsonb của Postgres sắp lại key (ngắn trước), nên không dựa vào thứ tự key để xếp cột.</summary>
    [Fact]
    public void Columns_put_label_first_then_metrics_regardless_of_key_order()
    {
        var report = AgentReport.Parse(JsonDocument.Parse("""
            {"period":{"from":"2025-01-01","to":"2025-12-31","region":null},"kpis":{},"summary":"",
             "sections":[{"title":"T","chart":{"type":"bar","title":"T","x":"category","y":"revenue"},
               "table":[{"orders":3,"revenue":2900,"category":"X","extra":1,"gross_profit":1400}]}]}
            """).RootElement);

        report.Sections.Single().Columns.Should().Equal("category", "revenue", "gross_profit", "orders", "extra");
    }
}
