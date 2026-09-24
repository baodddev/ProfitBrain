using System.Globalization;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

public static class DatasetAnalysis
{
    /// <summary>Dựng gợi ý mapping (kể cả định dạng ngày phát hiện được) và dòng mẫu dạng text.</summary>
    public static DetectedColumns Build(IReadOnlyList<string> headers, IReadOnlyList<IReadOnlyList<object?>> samples,
        string culture)
    {
        var columns = MappingSuggester.Suggest(headers);
        string? dateFormat = null;
        if (columns.TryGetValue(DatasetFields.TxnDate, out var dateHeader))
        {
            var index = headers.ToList().IndexOf(dateHeader);
            dateFormat = DateValueParser.DetectFormat(samples.Select(r => index < r.Count ? r[index] : null),
                CultureInfo.GetCultureInfo(culture));
        }

        var sampleText = samples
            .Select(r => (IReadOnlyList<string?>)headers.Select((_, i) => i < r.Count ? CellText.Format(r[i]) : null).ToList())
            .ToList();
        return new DetectedColumns(headers, new DatasetSchema(culture, dateFormat, columns, []), sampleText);
    }
}
