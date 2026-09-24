using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.UnitTests.Datasets;

public class TextNormalizerTests
{
    [Theory]
    [InlineData("Doanh thu", "doanhthu")]
    [InlineData("  ĐƠN GIÁ (VNĐ) ", "dongiavnd")]
    [InlineData("Mã SP", "masp")]
    [InlineData("Ngày_giao-dịch", "ngaygiaodich")]
    [InlineData("", "")]
    [InlineData(null, "")]
    public void Removes_diacritics_case_and_symbols(string? input, string expected) =>
        TextNormalizer.Normalize(input).Should().Be(expected);
}
