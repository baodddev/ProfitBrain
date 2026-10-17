namespace ProfitBrain.Application.Analysis;

/// <summary>Ngày tính quota theo giờ Việt Nam (UTC+7 cố định, không có giờ mùa hè).</summary>
public static class QuotaDay
{
    public static readonly TimeSpan Offset = TimeSpan.FromHours(7);

    public static DateOnly Of(DateTimeOffset now) => DateOnly.FromDateTime(now.ToOffset(Offset).Date);

    /// <summary>Số giây tới 00:00 giờ Việt Nam kế tiếp (tối thiểu 1) — dùng cho header Retry-After.</summary>
    public static int SecondsUntilNextDay(DateTimeOffset now)
    {
        var local = now.ToOffset(Offset);
        var midnight = new DateTimeOffset(local.Date.AddDays(1), Offset);
        return Math.Max(1, (int)Math.Ceiling((midnight - local).TotalSeconds));
    }
}
