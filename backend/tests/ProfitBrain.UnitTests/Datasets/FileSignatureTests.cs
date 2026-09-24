using System.Text;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.UnitTests.Datasets;

public class FileSignatureTests
{
    [Fact]
    public void Detects_utf8_csv_with_or_without_bom()
    {
        FileSignature.Detect("a.csv", Encoding.UTF8.GetBytes("Ngày,Doanh thu\n")).Should().Be(DatasetFileFormat.Csv);
        FileSignature.Detect("a.CSV", [0xEF, 0xBB, 0xBF, .. "a,b"u8.ToArray()]).Should().Be(DatasetFileFormat.Csv);
    }

    [Fact]
    public void Accepts_csv_head_cut_in_the_middle_of_a_multibyte_character()
    {
        var bytes = Encoding.UTF8.GetBytes("Ngày");
        FileSignature.Detect("a.csv", bytes.AsSpan(0, bytes.Length - 1)).Should().Be(DatasetFileFormat.Csv);
    }

    [Fact]
    public void Detects_xlsx_by_zip_signature()
    {
        FileSignature.Detect("a.xlsx", [0x50, 0x4B, 0x03, 0x04, 0x14, 0x00]).Should().Be(DatasetFileFormat.Xlsx);
    }

    [Theory]
    [InlineData("a.xlsx", new byte[] { 0x61, 0x2C, 0x62 })]              // text đổi đuôi thành .xlsx
    [InlineData("a.csv", new byte[] { 0x50, 0x4B, 0x03, 0x04, 0x00 })]   // zip đổi đuôi thành .csv (có byte 0)
    [InlineData("a.csv", new byte[] { 0xFF, 0xFE, 0x61, 0x00 })]         // UTF-16
    [InlineData("a.csv", new byte[] { 0x4E, 0x67, 0xE0, 0x79, 0x0A })]   // Latin-1 / Windows-1258
    [InlineData("a.txt", new byte[] { 0x61 })]
    [InlineData("a.xls", new byte[] { 0xD0, 0xCF, 0x11, 0xE0 })]
    public void Rejects_everything_else(string fileName, byte[] head) =>
        FileSignature.Detect(fileName, head).Should().BeNull();
}
