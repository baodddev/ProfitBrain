using System.IO.Compression;
using System.Text;
using ClosedXML.Excel;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Infrastructure.Datasets.Files;

namespace ProfitBrain.UnitTests.Datasets;

public sealed class TabularReaderTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("pb-reader-").FullName;
    private readonly TabularFileReaderFactory _factory = new();

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public void CsvReader_reads_headers_rows_and_row_numbers()
    {
        var path = WriteText("a.csv", "Ngày,Doanh thu,Ghi chú\n05/03/2026,\"1.234,5\",\"có, dấu phẩy\"\n\n06/03/2026,10,\n");

        using var reader = _factory.Open(path, DatasetFileFormat.Csv);

        reader.Headers.Should().Equal("Ngày", "Doanh thu", "Ghi chú");
        reader.Read().Should().BeTrue();
        reader.Current.Should().Equal("05/03/2026", "1.234,5", "có, dấu phẩy");
        reader.RowNumber.Should().Be(2);
        LastNonBlankRow(reader).Should().Be(4, "dòng trống bị bỏ qua nhưng số dòng vẫn đúng với file");
    }

    [Fact]
    public void CsvReader_detects_semicolon_and_strips_bom()
    {
        var path = Path.Combine(_dir, "excel-vn.csv");
        File.WriteAllText(path, "Ngày;Doanh thu\r\n05/03/2026;1.500.000\r\n", new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));

        using var reader = _factory.Open(path, DatasetFileFormat.Csv);

        reader.Headers.Should().Equal("Ngày", "Doanh thu");
        reader.Read().Should().BeTrue();
        reader.Current.Should().Equal("05/03/2026", "1.500.000");
    }

    [Fact]
    public void CsvReader_rejects_duplicate_headers()
    {
        var path = WriteText("dup.csv", "A,a\n1,2\n");

        var act = () => _factory.Open(path, DatasetFileFormat.Csv);

        act.Should().Throw<InvalidDatasetFileException>().WithMessage("*'A'*trùng*");
    }

    [Fact]
    public void CsvReader_rejects_invalid_utf8_after_the_checked_head()
    {
        var path = Path.Combine(_dir, "latin1.csv");
        File.WriteAllBytes(path, [.. "Ten,Doanh thu\nNg"u8.ToArray(), 0xE0, (byte)'y', (byte)',', (byte)'1', (byte)'\n']);

        var act = () =>
        {
            using var reader = _factory.Open(path, DatasetFileFormat.Csv);
            while (reader.Read()) { }
        };

        act.Should().Throw<InvalidDatasetFileException>().WithMessage("*UTF-8*");
    }

    [Fact]
    public void XlsxReader_returns_typed_cells()
    {
        var path = WriteXlsx(sheet =>
        {
            sheet.Cell(1, 1).Value = "Ngày";
            sheet.Cell(1, 2).Value = "Doanh thu";
            sheet.Cell(1, 3).Value = "Mã SP";
            sheet.Cell(2, 1).Value = new DateTime(2026, 3, 5);
            sheet.Cell(2, 2).Value = 1234.5;
            sheet.Cell(2, 3).Value = "SP01";
        });

        using var reader = _factory.Open(path, DatasetFileFormat.Xlsx);

        reader.Headers.Should().Equal("Ngày", "Doanh thu", "Mã SP");
        reader.Read().Should().BeTrue();
        reader.Current[0].Should().Be(new DateTime(2026, 3, 5));
        reader.Current[1].Should().Be(1234.5d);
        reader.Current[2].Should().Be("SP01");
        reader.RowNumber.Should().Be(2);
    }

    [Fact]
    public void XlsxReader_trims_trailing_blank_headers_and_keeps_blank_rows_detectable()
    {
        var path = WriteXlsx(sheet =>
        {
            sheet.Cell(1, 1).Value = "Ngày";
            sheet.Cell(1, 2).Value = "Doanh thu";
            sheet.Cell(1, 5).Style.Fill.BackgroundColor = XLColor.Yellow; // ô định dạng nhưng trống
            sheet.Cell(2, 1).Value = "05/03/2026";
            sheet.Cell(2, 2).Value = 10;
            sheet.Cell(4, 1).Value = "06/03/2026";
            sheet.Cell(4, 2).Value = 20;
        });

        using var reader = _factory.Open(path, DatasetFileFormat.Xlsx);

        reader.Headers.Should().Equal("Ngày", "Doanh thu");
        LastNonBlankRow(reader).Should().Be(4);
    }

    [Fact]
    public void XlsxReader_skips_empty_first_sheet()
    {
        var path = Path.Combine(_dir, "two-sheets.xlsx");
        using (var workbook = new XLWorkbook())
        {
            workbook.AddWorksheet("Trống");
            var data = workbook.AddWorksheet("Dữ liệu");
            data.Cell(1, 1).Value = "Ngày";
            data.Cell(1, 2).Value = "Doanh thu";
            workbook.SaveAs(path);
        }

        using var reader = _factory.Open(path, DatasetFileFormat.Xlsx);

        reader.Headers.Should().Equal("Ngày", "Doanh thu");
    }

    [Fact]
    public void XlsxReader_rejects_corrupt_files()
    {
        var path = Path.Combine(_dir, "corrupt.xlsx");
        File.WriteAllBytes(path, [0x50, 0x4B, 0x03, 0x04, 1, 2, 3]);

        var act = () => _factory.Open(path, DatasetFileFormat.Xlsx);

        act.Should().Throw<InvalidDatasetFileException>();
    }

    [Fact]
    public void Zip_bomb_is_rejected_before_reading()
    {
        var path = Path.Combine(_dir, "bomb.xlsx");
        using (var zip = ZipFile.Open(path, ZipArchiveMode.Create))
        {
            using var entry = zip.CreateEntry("xl/worksheets/sheet1.xml", CompressionLevel.SmallestSize).Open();
            var zeros = new byte[1024 * 1024];
            for (var i = 0; i < 20; i++)
                entry.Write(zeros);
        }

        var act = () => XlsxSafety.EnsureWithinLimits(path, maxUncompressedBytes: 10 * 1024 * 1024);

        act.Should().Throw<InvalidDatasetFileException>().WithMessage("*giải nén*");
    }

    private static int LastNonBlankRow(ITabularFileReader reader)
    {
        var last = reader.RowNumber;
        while (reader.Read())
        {
            if (!RowMapper.IsBlank(reader.Current))
                last = reader.RowNumber;
        }
        return last;
    }

    private string WriteText(string name, string content)
    {
        var path = Path.Combine(_dir, name);
        File.WriteAllText(path, content, new UTF8Encoding(false));
        return path;
    }

    private string WriteXlsx(Action<IXLWorksheet> fill)
    {
        var path = Path.Combine(_dir, $"{Guid.NewGuid():N}.xlsx");
        using var workbook = new XLWorkbook();
        fill(workbook.AddWorksheet("Sheet1"));
        workbook.SaveAs(path);
        return path;
    }
}
