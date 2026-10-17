using System.Text.Json;

namespace ProfitBrain.Infrastructure.Reports;

/// <summary>Kết quả <c>POST /report</c> của agent (business-analytics-agent/app/report.py), đọc để render file.</summary>
internal sealed record AgentReport(
    ReportPeriod Period,
    IReadOnlyDictionary<string, decimal> Kpis,
    IReadOnlyList<ReportSection> Sections,
    string Summary)
{
    public static AgentReport Parse(JsonElement json)
    {
        var period = json.GetProperty("period");
        return new AgentReport(
            new ReportPeriod(
                DateOnly.Parse(period.GetProperty("from").GetString()!),
                DateOnly.Parse(period.GetProperty("to").GetString()!),
                period.TryGetProperty("region", out var region) && region.ValueKind == JsonValueKind.String
                    ? region.GetString()
                    : null),
            json.GetProperty("kpis").EnumerateObject()
                .Where(p => p.Value.ValueKind == JsonValueKind.Number)
                .ToDictionary(p => p.Name, p => p.Value.GetDecimal()),
            json.GetProperty("sections").EnumerateArray().Select(ParseSection).ToList(),
            json.TryGetProperty("summary", out var summary) ? summary.GetString() ?? "" : "");
    }

    private static ReportSection ParseSection(JsonElement s)
    {
        var chart = s.GetProperty("chart");
        return new ReportSection(
            s.GetProperty("title").GetString()!,
            s.GetProperty("table").EnumerateArray()
                .Select(row => (IReadOnlyDictionary<string, JsonElement>)row.EnumerateObject()
                    .ToDictionary(p => p.Name, p => p.Value.Clone()))
                .ToList(),
            new ReportChart(
                chart.GetProperty("type").GetString()!,
                chart.GetProperty("title").GetString()!,
                chart.GetProperty("x").GetString()!,
                chart.GetProperty("y").GetString()!));
    }
}

internal sealed record ReportPeriod(DateOnly From, DateOnly To, string? Region);

/// <summary>Dữ liệu của biểu đồ chính là <see cref="Table"/> (agent gửi trùng ở <c>chart.data</c>).</summary>
internal sealed record ReportSection(string Title, IReadOnlyList<IReadOnlyDictionary<string, JsonElement>> Table, ReportChart Chart)
{
    private static readonly string[] MetricOrder = ["revenue", "gross_profit", "orders"];

    /// <summary>
    /// Cột nhãn (<c>chart.x</c>), rồi các chỉ số theo thứ tự cố định, rồi cột còn lại. Không dựa vào thứ tự key:
    /// jsonb của Postgres sắp lại key của object.
    /// </summary>
    public IReadOnlyList<string> Columns
    {
        get
        {
            if (Table.Count == 0)
                return [];
            var keys = Table[0].Keys.ToList();
            var ordered = new[] { Chart.X }.Concat(MetricOrder).Where(keys.Contains).ToList();
            return [.. ordered, .. keys.Except(ordered)];
        }
    }
}

internal sealed record ReportChart(string Type, string Title, string X, string Y);
