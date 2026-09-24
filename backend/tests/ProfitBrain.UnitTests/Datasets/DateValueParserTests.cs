using System.Globalization;
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.UnitTests.Datasets;

public class DateValueParserTests
{
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    private static readonly CultureInfo Us = CultureInfo.GetCultureInfo("en-US");

    [Theory]
    [InlineData("2026-03-05")]
    [InlineData("2026/03/05")]
    [InlineData("2026.3.5")]
    [InlineData("05/03/2026")]
    [InlineData("5/3/2026")]
    [InlineData("05-03-2026")]
    [InlineData("05.03.2026 14:30")]
    [InlineData("2026-03-05T14:30:00")]
    public void Flexible_formats_in_vietnamese_culture(string text)
    {
        DateValueParser.TryParse(text, Vi, null, out var date).Should().BeTrue();
        date.Should().Be(new DateOnly(2026, 3, 5));
    }

    [Fact]
    public void Ambiguous_day_month_follows_culture()
    {
        DateValueParser.TryParse("03/05/2026", Us, null, out var us).Should().BeTrue();
        us.Should().Be(new DateOnly(2026, 3, 5));
        DateValueParser.TryParse("03/05/2026", Vi, null, out var vi).Should().BeTrue();
        vi.Should().Be(new DateOnly(2026, 5, 3));
    }

    [Fact]
    public void Explicit_format_is_strict()
    {
        DateValueParser.TryParse("2026/03/05", Vi, "yyyy/MM/dd", out _).Should().BeTrue();
        DateValueParser.TryParse("05/03/2026", Vi, "yyyy/MM/dd", out _).Should().BeFalse();
    }

    [Fact]
    public void Excel_values_are_read_directly()
    {
        DateValueParser.TryParse(new DateTime(2026, 3, 5, 10, 0, 0), Vi, null, out var fromDate).Should().BeTrue();
        fromDate.Should().Be(new DateOnly(2026, 3, 5));
        DateValueParser.TryParse(46086d, Vi, null, out var fromSerial).Should().BeTrue();
        fromSerial.Should().Be(DateOnly.FromDateTime(DateTime.FromOADate(46086)));
    }

    [Theory]
    [InlineData("")]
    [InlineData("hôm qua")]
    [InlineData("31/02/2026")]
    [InlineData(null)]
    public void Invalid_values_are_rejected(string? text) =>
        DateValueParser.TryParse(text, Vi, null, out _).Should().BeFalse();

    [Fact]
    public void Detects_format_from_samples()
    {
        DateValueParser.DetectFormat(["05/03/2026", "25/12/2025", ""], Vi).Should().Be("d/M/yyyy");
        DateValueParser.DetectFormat(["2026-03-05", "2026-12-25"], Vi).Should().Be("yyyy-M-d");
        DateValueParser.DetectFormat([new DateTime(2026, 3, 5)], Vi).Should().BeNull("ô ngày của Excel không cần định dạng");
        DateValueParser.DetectFormat(["05/03/2026", "2026-03-05"], Vi).Should().BeNull("trộn định dạng → để parse linh hoạt");
    }
}
