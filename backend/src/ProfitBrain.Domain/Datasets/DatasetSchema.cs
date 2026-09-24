namespace ProfitBrain.Domain.Datasets;

/// <summary>
/// Mapping cột trong file → trường chuẩn (lưu jsonb). <see cref="Columns"/>: key là trường chuẩn (vd. <c>revenue</c>),
/// value là tên cột trong file. <see cref="ExtraColumns"/>: cột lưu nguyên văn vào <c>fact_sales.extra</c>.
/// </summary>
public sealed record DatasetSchema(
    string Culture,
    string? DateFormat,
    IReadOnlyDictionary<string, string> Columns,
    IReadOnlyList<string> ExtraColumns)
{
    public const string DefaultCulture = "vi-VN";
}

/// <summary>Kết quả phân tích file: tiêu đề, mapping gợi ý và vài dòng mẫu (dạng text) cho màn hình mapping.</summary>
public sealed record DetectedColumns(
    IReadOnlyList<string> Headers,
    DatasetSchema SuggestedMapping,
    IReadOnlyList<IReadOnlyList<string?>> SampleRows);

/// <param name="Row">Số dòng trong file (dòng tiêu đề = 1).</param>
public sealed record RowError(int Row, string? Column, string? Value, string Message);

/// <summary>Báo cáo lỗi của một version: lỗi cấp file (<see cref="Message"/>) hoặc lỗi từng dòng.</summary>
public sealed record ImportErrorReport(int TotalErrors, string? Message, IReadOnlyList<RowError> Errors)
{
    public static ImportErrorReport FileError(string message) => new(0, message, []);
}
