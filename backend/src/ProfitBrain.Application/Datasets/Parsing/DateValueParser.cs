using System.Globalization;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>
/// Đọc ngày linh hoạt: định dạng bắt đầu bằng năm luôn rõ nghĩa; dd/MM hay MM/dd theo culture.
/// Ô ngày và số serial của Excel đọc trực tiếp. Định dạng một chữ ("d", "M") chấp nhận cả 1 lẫn 2 chữ số.
/// </summary>
public static class DateValueParser
{
    private static readonly string[] YearFirst = ["yyyy-M-d", "yyyy/M/d", "yyyy.M.d"];
    private static readonly string[] DayFirst = ["d/M/yyyy", "d-M-yyyy", "d.M.yyyy"];
    private static readonly string[] MonthFirst = ["M/d/yyyy", "M-d-yyyy", "M.d.yyyy"];
    private static readonly string[] TimeSuffixes = ["", " H:m", " H:m:s", "'T'H:m", "'T'H:m:s"];

    // Khoảng hợp lệ của số serial ngày trong Excel (1900-01-01 … 9999-12-31).
    private const double MinOaDate = 1;
    private const double MaxOaDate = 2958465;

    public static IReadOnlyList<string> CandidateFormats(CultureInfo culture) =>
        [.. YearFirst, .. IsMonthFirst(culture) ? MonthFirst : DayFirst];

    public static bool TryParse(object? value, CultureInfo culture, string? format, out DateOnly date)
    {
        switch (value)
        {
            case DateTime dateTime:
                date = DateOnly.FromDateTime(dateTime);
                return true;
            case DateOnly dateOnly:
                date = dateOnly;
                return true;
            case double serial when serial is >= MinOaDate and <= MaxOaDate:
                date = DateOnly.FromDateTime(DateTime.FromOADate(serial));
                return true;
            case string text:
                return TryParseText(text.Trim(), culture, format, out date);
            default:
                date = default;
                return false;
        }
    }

    /// <summary>Định dạng đầu tiên đọc được mọi mẫu text; null nếu không có mẫu text hoặc các mẫu trộn định dạng.</summary>
    public static string? DetectFormat(IEnumerable<object?> samples, CultureInfo culture)
    {
        var texts = samples.OfType<string>().Select(s => s.Trim()).Where(s => s.Length > 0).ToList();
        if (texts.Count == 0)
            return null;
        return CandidateFormats(culture).FirstOrDefault(f => texts.All(t => TryParseText(t, culture, f, out _)));
    }

    private static bool TryParseText(string text, CultureInfo culture, string? format, out DateOnly date)
    {
        date = default;
        if (text.Length == 0)
            return false;

        var formats = format is null ? CandidateFormats(culture) : [format];
        foreach (var f in formats)
        foreach (var suffix in TimeSuffixes)
        {
            if (DateTime.TryParseExact(text, f + suffix, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
            {
                date = DateOnly.FromDateTime(parsed);
                return true;
            }
        }
        return false;
    }

    private static bool IsMonthFirst(CultureInfo culture)
    {
        var pattern = culture.DateTimeFormat.ShortDatePattern;
        return pattern.IndexOf('M') < pattern.IndexOf('d');
    }
}
