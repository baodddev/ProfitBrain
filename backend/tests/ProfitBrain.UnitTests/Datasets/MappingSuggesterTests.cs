using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.UnitTests.Datasets;

public class MappingSuggesterTests
{
    [Fact]
    public void Suggests_vietnamese_headers()
    {
        var mapping = MappingSuggester.Suggest(
            ["Ngày", "Mã SP", "Tên sản phẩm", "Khu vực", "Số lượng", "Doanh thu", "Giá vốn", "Ghi chú"]);

        mapping.Should().BeEquivalentTo(new Dictionary<string, string>
        {
            ["txn_date"] = "Ngày",
            ["product_code"] = "Mã SP",
            ["product_name"] = "Tên sản phẩm",
            ["region"] = "Khu vực",
            ["quantity"] = "Số lượng",
            ["revenue"] = "Doanh thu",
            ["cost"] = "Giá vốn"
        });
    }

    [Fact]
    public void Suggests_english_headers_and_partial_matches()
    {
        var mapping = MappingSuggester.Suggest(["Order Date", "SKU", "Sales Amount (VND)", "Sales Channel"]);

        mapping["txn_date"].Should().Be("Order Date");
        mapping["product_code"].Should().Be("SKU");
        mapping["revenue"].Should().Be("Sales Amount (VND)");
        mapping["channel"].Should().Be("Sales Channel");
    }

    [Fact]
    public void Does_not_guess_unrelated_columns_or_reuse_a_column()
    {
        var mapping = MappingSuggester.Suggest(["Ghi chú", "Người tạo", "Doanh thu"]);

        mapping.Should().ContainSingle().Which.Should().Be(new KeyValuePair<string, string>("revenue", "Doanh thu"));
    }
}
