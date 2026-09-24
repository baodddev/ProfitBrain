using System.Globalization;
using System.Text.RegularExpressions;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>
/// Đọc số theo culture, chấp nhận ký hiệu tiền tệ và khoảng trắng phân cách nghìn.
/// Với vi-VN: "1.500" là 1500 (nhóm 3 chữ số), "1.5" là 1,5 (một dấu chấm không theo nhóm → dấu thập phân kiểu quốc tế).
/// </summary>
public static partial class NumberValueParser
{
    public static bool TryParse(object? value, CultureInfo culture, out decimal number)
    {
        switch (value)
        {
            case decimal d:
                number = d;
                return true;
            case double x when double.IsFinite(x) && Math.Abs(x) < 7.9e27:
                number = (decimal)x;
                return true;
            case int i:
                number = i;
                return true;
            case long l:
                number = l;
                return true;
            case string text:
                return TryParseText(text, culture, out number);
            default:
                number = 0;
                return false;
        }
    }

    private static bool TryParseText(string raw, CultureInfo culture, out decimal number)
    {
        number = 0;
        var text = CurrencyRegex().Replace(raw, string.Empty).Replace(" ", string.Empty).Replace(" ", string.Empty);
        if (text.Length == 0)
            return false;

        var decimalSeparator = culture.NumberFormat.NumberDecimalSeparator;
        var groupSeparator = culture.NumberFormat.NumberGroupSeparator;

        if (text.Contains(decimalSeparator))
            return text.Split(decimalSeparator).Length == 2 &&
                   decimal.TryParse(text, NumberStyles.Number, culture, out number);

        if (groupSeparator.Length > 0 && text.Contains(groupSeparator))
        {
            var grouped = new Regex($@"^[-+]?\d{{1,3}}({Regex.Escape(groupSeparator)}\d{{3}})+$");
            if (grouped.IsMatch(text))
                return decimal.TryParse(text, NumberStyles.Number, culture, out number);

            var separators = text.Split(groupSeparator).Length - 1;
            return separators == 1 && decimal.TryParse(text.Replace(groupSeparator, "."), NumberStyles.Number,
                CultureInfo.InvariantCulture, out number);
        }

        return decimal.TryParse(text, NumberStyles.Number, culture, out number);
    }

    [GeneratedRegex(@"(?i)vn[dđ]|[đ₫$]")]
    private static partial Regex CurrencyRegex();
}
