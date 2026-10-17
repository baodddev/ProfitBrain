using System.Text;
using ClosedXML.Excel;
using ProfitBrain.Infrastructure.Reports;

namespace ProfitBrain.UnitTests.Reports;

public class ReportPdfRendererTests
{
    static ReportPdfRendererTests() => QuestPDF.Settings.CheckIfAllTextGlyphsAreAvailable = true;

    private static void ShouldBePdf(byte[] pdf)
    {
        Encoding.ASCII.GetString(pdf, 0, 4).Should().Be("%PDF");
        pdf.Length.Should().BeGreaterThan(1000);
    }

    [Fact]
    public void Renders_vietnamese_text() => ShouldBePdf(ReportPdfRenderer.Render(ReportJson.Sample(), "Bán hàng Miền Trung"));

    [Fact]
    public void Empty_report_renders() => ShouldBePdf(ReportPdfRenderer.Render(ReportJson.Empty(), "Trống"));
}

public class ReportExcelRendererTests
{
    private static XLWorkbook Open(byte[] xlsx) => new(new MemoryStream(xlsx));

    [Fact]
    public void Has_overview_and_one_sheet_per_section()
    {
        using var workbook = Open(ReportExcelRenderer.Render(ReportJson.Sample(), "Bán hàng"));

        workbook.Worksheets.Select(w => w.Name).Should().Equal("Tổng quan", "Theo danh mục", "Doanh thu theo tháng");
        var overview = workbook.Worksheet("Tổng quan");
        var revenueRow = overview.RowsUsed().Single(r => r.Cell(1).GetString() == "Doanh thu");
        revenueRow.Cell(2).DataType.Should().Be(XLDataType.Number);
        revenueRow.Cell(2).GetValue<decimal>().Should().Be(3000);

        var categories = workbook.Worksheet("Theo danh mục");
        categories.Cell(1, 1).GetString().Should().Be("Danh mục");
        categories.Cell(2, 1).GetString().Should().Be("X");
        categories.Cell(2, 2).GetValue<decimal>().Should().Be(2900);
    }

    [Fact]
    public void Empty_report_has_overview_only()
    {
        using var workbook = Open(ReportExcelRenderer.Render(ReportJson.Empty(), "Trống"));
        workbook.Worksheets.Select(w => w.Name).Should().Equal("Tổng quan");
    }

    [Fact]
    public void Sheet_names_are_sanitized()
    {
        var section = ReportJson.Section("bar", "Top/10: sản phẩm bán chạy nhất năm nay", ("A", 1));
        var report = ReportJson.Sample() with { Sections = [section, section] };

        using var workbook = Open(ReportExcelRenderer.Render(report, "x"));
        var names = workbook.Worksheets.Skip(1).Select(w => w.Name).ToList();
        names.Should().HaveCount(2).And.OnlyHaveUniqueItems();
        names.Should().AllSatisfy(n => { n.Length.Should().BeLessThanOrEqualTo(31); n.Should().NotContainAny("/", ":"); });
    }
}
