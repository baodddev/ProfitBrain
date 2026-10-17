using System.Globalization;
using System.Text.Json;

namespace ProfitBrain.Infrastructure.Reports;

/// <summary>Nhãn tiếng Việt và định dạng số cho file báo cáo (khớp KPI_CATALOG của FE).</summary>
internal static class ReportLabels
{
    public static readonly CultureInfo Culture = CultureInfo.GetCultureInfo("vi-VN");

    public static readonly IReadOnlyList<(string Code, string Label, bool IsPercent)> Kpis =
    [
        ("revenue", "Doanh thu", false),
        ("gross_profit", "Lợi nhuận gộp", false),
        ("gross_margin_pct", "Biên lợi nhuận gộp (%)", true),
        ("orders", "Số đơn", false),
        ("units", "Số lượng bán", false),
        ("discount", "Chiết khấu", false),
        ("avg_order_value", "Giá trị đơn trung bình", false)
    ];

    private static readonly Dictionary<string, string> Columns = new()
    {
        ["revenue"] = "Doanh thu",
        ["gross_profit"] = "Lợi nhuận gộp",
        ["orders"] = "Số đơn",
        ["category"] = "Danh mục",
        ["region"] = "Khu vực",
        ["channel"] = "Kênh bán",
        ["customer_segment"] = "Phân khúc",
        ["product_name"] = "Sản phẩm",
        ["month"] = "Tháng"
    };

    public static string Column(string key) => Columns.GetValueOrDefault(key, key);

    public static string KpiLabel(string code) => Kpis.FirstOrDefault(k => k.Code == code).Label ?? code;

    public static string Number(decimal value, bool percent = false) =>
        value.ToString(percent ? "N2" : "N0", Culture);

    public static string Date(DateOnly date) => date.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);

    public static string Period(ReportPeriod p) =>
        $"Từ {Date(p.From)} đến {Date(p.To)}" + (p.Region is { } region ? $" · Khu vực: {region}" : "");

    /// <summary>Giá trị số của ô, hoặc null nếu ô không phải số.</summary>
    public static decimal? NumberOf(JsonElement cell) =>
        cell.ValueKind == JsonValueKind.Number ? cell.GetDecimal() : null;

    public static string Text(JsonElement cell) => cell.ValueKind switch
    {
        JsonValueKind.Number => Number(cell.GetDecimal()),
        JsonValueKind.String => cell.GetString()!,
        JsonValueKind.Null or JsonValueKind.Undefined => "",
        _ => cell.GetRawText()
    };
}
