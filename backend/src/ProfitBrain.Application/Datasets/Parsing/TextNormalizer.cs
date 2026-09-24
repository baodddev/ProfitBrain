using System.Globalization;
using System.Text;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>Chuẩn hóa tên cột để so khớp: bỏ dấu tiếng Việt, chữ thường, chỉ giữ chữ cái/chữ số ASCII.</summary>
public static class TextNormalizer
{
    public static string Normalize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
            return string.Empty;

        var decomposed = text.Trim().ToLowerInvariant().Replace('đ', 'd').Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(decomposed.Length);
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark && char.IsAsciiLetterOrDigit(c))
                builder.Append(c);
        }
        return builder.ToString();
    }
}
