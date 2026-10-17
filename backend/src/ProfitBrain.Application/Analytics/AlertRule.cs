namespace ProfitBrain.Application.Analytics;

/// <summary>Cảnh báo KPI chậm tiến độ: thấp hơn mục tiêu tháng nhân tỉ lệ ngày đã qua.</summary>
public static class AlertRule
{
    /// <summary>KPI cộng dồn theo ngày được; tỉ lệ (biên LN, giá trị đơn) và chiết khấu (cao mới xấu) không đặt mục tiêu.</summary>
    public static readonly string[] TargetableKpis = ["revenue", "gross_profit", "orders", "units"];

    /// <summary>
    /// Mức cần đạt tới hết hôm qua: <c>target × số ngày trọn đã qua / số ngày của tháng</c>.
    /// null khi <paramref name="today"/> không thuộc tháng hoặc là ngày 1 (chưa có ngày trọn nào).
    /// </summary>
    public static decimal? ExpectedToDate(decimal target, DateOnly month, DateOnly today)
    {
        if (today.Year != month.Year || today.Month != month.Month || today.Day == 1)
            return null;
        return target * (today.Day - 1) / DateTime.DaysInMonth(month.Year, month.Month);
    }

    public static decimal Actual(KpiTotals totals, string kpiCode) => kpiCode switch
    {
        "revenue" => totals.Revenue,
        "gross_profit" => totals.GrossProfit,
        "orders" => totals.Orders,
        "units" => totals.Units,
        _ => throw new ArgumentOutOfRangeException(nameof(kpiCode), kpiCode, "KPI không đặt mục tiêu được.")
    };
}
