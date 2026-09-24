using System.Globalization;
using System.Text;
using CsvHelper;
using CsvHelper.Configuration;
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.Infrastructure.Datasets.Files;

/// <summary>CSV UTF-8 (có hoặc không BOM), tự nhận dấu phân cách , ; tab |.</summary>
internal sealed class CsvTabularFileReader : ITabularFileReader
{
    private readonly StreamReader _stream;
    private readonly CsvReader _csv;
    private object?[] _current = [];

    public CsvTabularFileReader(string path)
    {
        _stream = new StreamReader(path, new UTF8Encoding(false, throwOnInvalidBytes: true),
            detectEncodingFromByteOrderMarks: true);
        var config = new CsvConfiguration(CultureInfo.InvariantCulture)
        {
            DetectDelimiter = true,
            DetectDelimiterValues = [",", ";", "\t", "|"],
            BadDataFound = null,
            MissingFieldFound = null
        };
        _csv = new CsvReader(_stream, config);

        try
        {
            if (!Advance())
                throw new InvalidDatasetFileException("File không có dòng tiêu đề.");
            Headers = HeaderRules.TrimTrailingBlank(_csv.Parser.Record ?? []);
            HeaderRules.EnsureValid(Headers);
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    public IReadOnlyList<string> Headers { get; }

    public IReadOnlyList<object?> Current => _current;

    public int RowNumber => _csv.Parser.RawRow;

    public bool Read()
    {
        if (!Advance())
            return false;
        _current = [.. _csv.Parser.Record ?? []];
        return true;
    }

    private bool Advance()
    {
        try
        {
            return _csv.Read();
        }
        catch (DecoderFallbackException)
        {
            throw new InvalidDatasetFileException("File CSV không phải mã hóa UTF-8. Hãy lưu lại với \"CSV UTF-8\".");
        }
    }

    public void Dispose()
    {
        _csv.Dispose();
        _stream.Dispose();
    }
}
