using System.Globalization;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

public sealed record FactRow(
    DateOnly TxnDate,
    decimal Revenue,
    string? ProductCode,
    string? ProductName,
    string? Category,
    string? Region,
    string? Channel,
    string? CustomerSegment,
    decimal? Quantity,
    decimal? Cost,
    decimal? Discount,
    IReadOnlyDictionary<string, string?>? Extra);

/// <summary>Chuyển một dòng của file thành <see cref="FactRow"/> theo mapping; gom mọi lỗi của dòng.</summary>
public sealed class RowMapper
{
    private const int MaxErrorValueLength = 100;

    // Giới hạn của cột numeric trong fact_sales: quantity numeric(18,4), tiền numeric(18,2).
    private const decimal MaxQuantity = 1e14m;
    private const decimal MaxAmount = 1e16m;

    private readonly IReadOnlyList<string> _headers;
    private readonly CultureInfo _culture;
    private readonly string? _dateFormat;
    private readonly Dictionary<string, int> _fieldIndex;
    private readonly (string Name, int Index)[] _extra;

    /// <exception cref="InvalidDatasetFileException">Mapping trỏ tới cột không có trong file.</exception>
    public RowMapper(IReadOnlyList<string> headers, DatasetSchema schema)
    {
        _headers = headers;
        _culture = CultureInfo.GetCultureInfo(schema.Culture);
        _dateFormat = schema.DateFormat;
        _fieldIndex = schema.Columns.ToDictionary(c => c.Key, c => IndexOf(headers, c.Value));
        _extra = schema.ExtraColumns.Select(c => (c, IndexOf(headers, c))).ToArray();
    }

    public static bool IsBlank(IReadOnlyList<object?> cells) =>
        cells.All(c => c is null || c is string s && string.IsNullOrWhiteSpace(s));

    /// <returns>null nếu dòng có lỗi (lỗi đã được thêm vào <paramref name="errors"/>).</returns>
    public FactRow? Map(IReadOnlyList<object?> cells, int rowNumber, ImportErrorCollector errors)
    {
        var before = errors.Total;

        var txnDate = ReadDate(DatasetFields.TxnDate, cells, rowNumber, errors);
        var revenue = ReadDecimal(DatasetFields.Revenue, cells, rowNumber, errors, required: true);
        var productCode = ReadText(DatasetFields.ProductCode, cells, rowNumber, errors);
        var productName = ReadText(DatasetFields.ProductName, cells, rowNumber, errors);
        var category = ReadText(DatasetFields.Category, cells, rowNumber, errors);
        var region = ReadText(DatasetFields.Region, cells, rowNumber, errors);
        var channel = ReadText(DatasetFields.Channel, cells, rowNumber, errors);
        var segment = ReadText(DatasetFields.CustomerSegment, cells, rowNumber, errors);
        var quantity = ReadDecimal(DatasetFields.Quantity, cells, rowNumber, errors, required: false);
        var cost = ReadDecimal(DatasetFields.Cost, cells, rowNumber, errors, required: false);
        var discount = ReadDecimal(DatasetFields.Discount, cells, rowNumber, errors, required: false);

        Dictionary<string, string?>? extra = null;
        foreach (var (name, index) in _extra)
        {
            var text = CellText.Format(Cell(cells, index));
            if (TextError(rowNumber, name, text) is { } error)
            {
                errors.Add(error);
                continue;
            }
            (extra ??= [])[name] = text;
        }

        if (errors.Total > before)
            return null;

        return new FactRow(txnDate!.Value, revenue!.Value, productCode, productName, category, region, channel, segment,
            quantity, cost, discount, extra);
    }

    private DateOnly? ReadDate(string field, IReadOnlyList<object?> cells, int row, ImportErrorCollector errors)
    {
        var value = Cell(cells, _fieldIndex[field]);
        if (IsEmpty(value))
        {
            errors.Add(new RowError(row, ColumnOf(field), null, "Thiếu giá trị bắt buộc"));
            return null;
        }
        if (DateValueParser.TryParse(value, _culture, _dateFormat, out var date))
            return date;
        errors.Add(new RowError(row, ColumnOf(field), Shorten(value), "Ngày không hợp lệ"));
        return null;
    }

    private decimal? ReadDecimal(string field, IReadOnlyList<object?> cells, int row, ImportErrorCollector errors,
        bool required)
    {
        if (!_fieldIndex.TryGetValue(field, out var index))
            return null;
        var value = Cell(cells, index);
        if (IsEmpty(value))
        {
            if (required)
                errors.Add(new RowError(row, ColumnOf(field), null, "Thiếu giá trị bắt buộc"));
            return null;
        }
        if (NumberValueParser.TryParse(value, _culture, out var number))
        {
            if (Math.Abs(number) < (field == DatasetFields.Quantity ? MaxQuantity : MaxAmount))
                return number;
            errors.Add(new RowError(row, ColumnOf(field), Shorten(value), "Giá trị quá lớn"));
            return null;
        }
        errors.Add(new RowError(row, ColumnOf(field), Shorten(value), "Không phải số hợp lệ"));
        return null;
    }

    private string? ReadText(string field, IReadOnlyList<object?> cells, int row, ImportErrorCollector errors)
    {
        if (!_fieldIndex.TryGetValue(field, out var index))
            return null;
        var text = CellText.Format(Cell(cells, index));
        if (TextError(row, ColumnOf(field), text) is { } error)
        {
            errors.Add(error);
            return null;
        }
        return text;
    }

    /// <summary>Text quá dài hoặc chứa ký tự NUL (Postgres không lưu được NUL trong varchar/jsonb).</summary>
    private static RowError? TextError(int row, string column, string? text) => text switch
    {
        { Length: > DatasetLimits.MaxCellLength } =>
            new RowError(row, column, text[..MaxErrorValueLength], $"Dài quá {DatasetLimits.MaxCellLength} ký tự"),
        not null when text.Contains('\0') => new RowError(row, column, null, "Chứa ký tự không hợp lệ"),
        _ => null
    };

    private string ColumnOf(string field) => _headers[_fieldIndex[field]];

    private static object? Cell(IReadOnlyList<object?> cells, int index) => index < cells.Count ? cells[index] : null;

    private static bool IsEmpty(object? value) => value is null || value is string s && string.IsNullOrWhiteSpace(s);

    private static string? Shorten(object? value)
    {
        var text = CellText.Format(value);
        return text is { Length: > MaxErrorValueLength } ? text[..MaxErrorValueLength] : text;
    }

    private static int IndexOf(IReadOnlyList<string> headers, string column)
    {
        for (var i = 0; i < headers.Count; i++)
        {
            if (string.Equals(headers[i].Trim(), column.Trim(), StringComparison.OrdinalIgnoreCase))
                return i;
        }
        throw new InvalidDatasetFileException($"File không có cột '{column}'.");
    }
}
