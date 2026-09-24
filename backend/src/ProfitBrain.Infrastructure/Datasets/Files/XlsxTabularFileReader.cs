using System.Text;
using ExcelDataReader;
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.Infrastructure.Datasets.Files;

/// <summary>
/// Đọc .xlsx dạng stream bằng ExcelDataReader (không nạp cả workbook như ClosedXML).
/// Lấy sheet đầu tiên có dữ liệu; dòng đầu tiên không trống là tiêu đề.
/// </summary>
internal sealed class XlsxTabularFileReader : ITabularFileReader
{
    static XlsxTabularFileReader() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    private readonly FileStream _file;
    private readonly IExcelDataReader _reader = null!;
    private object?[] _current = [];
    private int _row;

    public XlsxTabularFileReader(string path)
    {
        XlsxSafety.EnsureWithinLimits(path);
        _file = File.OpenRead(path);
        try
        {
            _reader = ExcelReaderFactory.CreateOpenXmlReader(_file);
            Headers = ReadHeaders();
            HeaderRules.EnsureValid(Headers);
        }
        catch (Exception e)
        {
            _reader?.Dispose();
            _file.Dispose();
            if (e is InvalidDatasetFileException)
                throw;
            throw new InvalidDatasetFileException("File Excel bị hỏng hoặc không đúng định dạng .xlsx.");
        }
    }

    public IReadOnlyList<string> Headers { get; } = [];

    public IReadOnlyList<object?> Current => _current;

    public int RowNumber => _row;

    public bool Read()
    {
        if (!_reader.Read())
            return false;
        _row++;
        _current = ReadCells();
        return true;
    }

    public void Dispose()
    {
        _reader.Dispose();
        _file.Dispose();
    }

    private IReadOnlyList<string> ReadHeaders()
    {
        do
        {
            _row = 0;
            while (_reader.Read())
            {
                _row++;
                var cells = ReadCells();
                if (!RowMapper.IsBlank(cells))
                    return HeaderRules.TrimTrailingBlank(cells.Select(CellText.Format));
            }
        } while (_reader.NextResult());

        throw new InvalidDatasetFileException("File Excel không có dữ liệu.");
    }

    private object?[] ReadCells()
    {
        var cells = new object?[_reader.FieldCount];
        for (var i = 0; i < cells.Length; i++)
            cells[i] = _reader.GetValue(i);
        return cells;
    }
}
