using System.Globalization;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>Chuyển giá trị ô (string/double/DateTime/bool của CSV hoặc Excel) thành text để hiển thị hoặc lưu.</summary>
public static class CellText
{
    public static string? Format(object? value) => value switch
    {
        null => null,
        string s => string.IsNullOrWhiteSpace(s) ? null : s.Trim(),
        DateTime d => d.TimeOfDay == TimeSpan.Zero
            ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : d.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
        IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
        _ => value.ToString()
    };
}
