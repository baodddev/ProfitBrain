using System.Xml.Linq;
using ProfitBrain.Infrastructure.Reports;

namespace ProfitBrain.UnitTests.Reports;

public class SvgChartTests
{
    private static XDocument Render(ReportSection section) => XDocument.Parse(SvgChart.Render(section)!);

    private static int CountClass(XDocument svg, string cls) =>
        svg.Descendants().Count(e => (string?)e.Attribute("class") == cls);

    [Fact]
    public void Bar_has_one_rect_per_row()
    {
        var svg = Render(ReportJson.Section("bar", "T", ("A", 3), ("B", 2), ("C", 1)));
        CountClass(svg, "bar").Should().Be(3);
    }

    [Fact]
    public void Line_has_point_per_row()
    {
        var svg = Render(ReportJson.Section("line", "T", ("2025-01", 3), ("2025-02", 5), ("2025-03", 4)));
        svg.Descendants().Count(e => e.Name.LocalName == "polyline").Should().Be(1);
        svg.Descendants().Count(e => e.Name.LocalName == "circle").Should().Be(3);
    }

    [Fact]
    public void Pie_folds_extra_slices_into_other()
    {
        var rows = Enumerable.Range(1, 7).Select(i => ($"P{i}", (decimal)(10 - i))).ToArray();
        var svg = Render(ReportJson.Section("pie", "T", rows));
        CountClass(svg, "slice").Should().Be(6);
        svg.Descendants().Any(e => e.Name.LocalName == "text" && e.Value == "Khác").Should().BeTrue();
    }

    [Fact]
    public void Escapes_and_truncates_labels()
    {
        var longName = new string('x', 200);
        var text = SvgChart.Render(ReportJson.Section("bar", "T", ("A&B <x>", 1), (longName, 2)))!;

        FluentActions.Invoking(() => XDocument.Parse(text)).Should().NotThrow();
        text.Should().Contain("A&amp;B &lt;x&gt;").And.NotContain(longName);
    }

    [Fact]
    public void Empty_table_returns_null() =>
        SvgChart.Render(ReportJson.Section("bar", "T")).Should().BeNull();
}
