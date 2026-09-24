namespace ProfitBrain.Application.Datasets.Parsing;

public static class HeaderRules
{
    /// <summary>Tiêu đề phải có, không trống ở giữa, không trùng, không quá số cột cho phép.</summary>
    public static void EnsureValid(IReadOnlyList<string> headers)
    {
        if (headers.Count == 0)
            throw new InvalidDatasetFileException("File không có dòng tiêu đề.");
        if (headers.Count > DatasetLimits.MaxColumns)
            throw new InvalidDatasetFileException(
                $"File có {headers.Count} cột, vượt giới hạn {DatasetLimits.MaxColumns} cột.");

        for (var i = 0; i < headers.Count; i++)
        {
            if (string.IsNullOrWhiteSpace(headers[i]))
                throw new InvalidDatasetFileException($"Cột thứ {i + 1} không có tiêu đề.");
        }

        var duplicate = headers.GroupBy(h => h.Trim(), StringComparer.OrdinalIgnoreCase).FirstOrDefault(g => g.Count() > 1);
        if (duplicate is not null)
            throw new InvalidDatasetFileException($"Tiêu đề cột '{duplicate.Key}' bị trùng.");
    }

    /// <summary>Bỏ các ô tiêu đề trống ở cuối (Excel hay có cột đã định dạng nhưng không có dữ liệu).</summary>
    public static IReadOnlyList<string> TrimTrailingBlank(IEnumerable<string?> headers)
    {
        var list = headers.Select(h => h?.Trim() ?? string.Empty).ToList();
        while (list.Count > 0 && list[^1].Length == 0)
            list.RemoveAt(list.Count - 1);
        return list;
    }
}
