using System.Globalization;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

public sealed record SchemaError(string Property, string Message);

/// <summary>Kiểm tra mapping: đủ trường bắt buộc, trường tồn tại, không chọn trùng cột, cột có trong file.</summary>
public static class SchemaRules
{
    private const int MaxDateFormatLength = 50;

    /// <summary>Trim tên, điền culture mặc định, thay null bằng rỗng (JSON từ client có thể thiếu trường).</summary>
    public static DatasetSchema Normalize(DatasetSchema schema) => new(
        string.IsNullOrWhiteSpace(schema.Culture) ? DatasetSchema.DefaultCulture : schema.Culture.Trim(),
        string.IsNullOrWhiteSpace(schema.DateFormat) ? null : schema.DateFormat.Trim(),
        (schema.Columns ?? new Dictionary<string, string>())
            .Where(c => !string.IsNullOrWhiteSpace(c.Key))
            .ToDictionary(c => c.Key.Trim(), c => c.Value?.Trim() ?? string.Empty),
        (schema.ExtraColumns ?? []).Where(c => !string.IsNullOrWhiteSpace(c)).Select(c => c.Trim()).ToList());

    /// <param name="headers">Tiêu đề của file; null khi chỉ lưu mapping cho lần upload sau.</param>
    public static IReadOnlyList<SchemaError> Validate(DatasetSchema schema, IReadOnlyList<string>? headers)
    {
        List<SchemaError> errors = [];

        if (!IsValidCulture(schema.Culture))
            errors.Add(new("culture", $"Culture '{schema.Culture}' không hợp lệ"));

        if (schema.DateFormat is { } format &&
            (format.Length > MaxDateFormatLength || !format.Contains('y') || !format.Contains('M') || !format.Contains('d')))
            errors.Add(new("dateFormat", "Định dạng ngày phải có năm (y), tháng (M) và ngày (d)"));

        foreach (var field in DatasetFields.All.Where(f => f.Required && !schema.Columns.ContainsKey(f.Key)))
            errors.Add(new($"columns.{field.Key}", $"Bắt buộc chọn cột cho '{field.Label}'"));

        foreach (var (key, column) in schema.Columns)
        {
            if (DatasetFields.Find(key) is null)
                errors.Add(new($"columns.{key}", $"Trường '{key}' không tồn tại"));
            else if (string.IsNullOrWhiteSpace(column))
                errors.Add(new($"columns.{key}", "Tên cột không được để trống"));
        }

        var duplicates = schema.Columns.Values.Concat(schema.ExtraColumns)
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .GroupBy(c => c.Trim(), StringComparer.OrdinalIgnoreCase)
            .Where(g => g.Count() > 1)
            .Select(g => g.Key);
        foreach (var column in duplicates)
            errors.Add(new("columns", $"Cột '{column}' được chọn nhiều lần"));

        if (headers is not null)
        {
            var available = new HashSet<string>(headers.Select(h => h.Trim()), StringComparer.OrdinalIgnoreCase);
            foreach (var (key, column) in schema.Columns.Where(c => !string.IsNullOrWhiteSpace(c.Value)))
            {
                if (!available.Contains(column.Trim()))
                    errors.Add(new($"columns.{key}", $"File không có cột '{column}'"));
            }
            foreach (var column in schema.ExtraColumns.Where(c => !available.Contains(c.Trim())))
                errors.Add(new("extraColumns", $"File không có cột '{column}'"));
        }

        return errors;
    }

    private static bool IsValidCulture(string culture)
    {
        try
        {
            return !CultureInfo.GetCultureInfo(culture, predefinedOnly: true).Equals(CultureInfo.InvariantCulture);
        }
        catch (CultureNotFoundException)
        {
            return false;
        }
    }
}
