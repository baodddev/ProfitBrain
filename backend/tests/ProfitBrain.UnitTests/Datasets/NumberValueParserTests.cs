using System.Globalization;
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.UnitTests.Datasets;

public class NumberValueParserTests
{
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    private static readonly CultureInfo Us = CultureInfo.GetCultureInfo("en-US");

    [Theory]
    [InlineData("1.234.567,89", "1234567.89")]
    [InlineData("1234567.89", "1234567.89")]
    [InlineData("1.500", "1500")]
    [InlineData("1.5", "1.5")]
    [InlineData("1.500.000 đ", "1500000")]
    [InlineData("2.000.000₫", "2000000")]
    [InlineData("1 500 000 VND", "1500000")]
    [InlineData("-2.000", "-2000")]
    [InlineData("0,5", "0.5")]
    public void Vietnamese_numbers(string text, string expected)
    {
        NumberValueParser.TryParse(text, Vi, out var value).Should().BeTrue();
        value.Should().Be(decimal.Parse(expected, CultureInfo.InvariantCulture));
    }

    [Theory]
    [InlineData("1,234,567.89", "1234567.89")]
    [InlineData("1234,5", "1234.5")]
    [InlineData("$1,500", "1500")]
    public void Us_numbers(string text, string expected)
    {
        NumberValueParser.TryParse(text, Us, out var value).Should().BeTrue();
        value.Should().Be(decimal.Parse(expected, CultureInfo.InvariantCulture));
    }

    [Fact]
    public void Excel_numbers_are_read_directly()
    {
        NumberValueParser.TryParse(1234.5d, Vi, out var value).Should().BeTrue();
        value.Should().Be(1234.5m);
    }

    [Theory]
    [InlineData("abc")]
    [InlineData("1.2.3,4,5")]
    [InlineData("")]
    [InlineData(null)]
    public void Invalid_numbers_are_rejected(string? text) =>
        NumberValueParser.TryParse(text, Vi, out _).Should().BeFalse();
}
