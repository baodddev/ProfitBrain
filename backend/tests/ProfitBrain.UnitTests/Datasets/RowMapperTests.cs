using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.UnitTests.Datasets;

public class RowMapperTests
{
    private static readonly string[] Headers = ["Ngày", "Mã SP", "Doanh thu", "SL", "Ghi chú"];
    private static readonly DatasetSchema Schema = new("vi-VN", null,
        new Dictionary<string, string>
        {
            ["txn_date"] = "ngày", // khác hoa thường vẫn khớp
            ["product_code"] = "Mã SP",
            ["revenue"] = "Doanh thu",
            ["quantity"] = "SL"
        },
        ["Ghi chú"]);

    [Fact]
    public void Maps_a_valid_row()
    {
        var errors = new ImportErrorCollector();
        var row = new RowMapper(Headers, Schema).Map(["05/03/2026", 1001d, "1.234.567,5", "2", "Khách quen"], 2, errors);

        errors.HasErrors.Should().BeFalse();
        row.Should().NotBeNull();
        row!.TxnDate.Should().Be(new DateOnly(2026, 3, 5));
        row.ProductCode.Should().Be("1001");
        row.Revenue.Should().Be(1234567.5m);
        row.Quantity.Should().Be(2);
        row.Extra.Should().BeEquivalentTo(new Dictionary<string, string?> { ["Ghi chú"] = "Khách quen" });
    }

    [Fact]
    public void Reports_every_error_of_a_row_with_row_number_and_column()
    {
        var errors = new ImportErrorCollector();
        var row = new RowMapper(Headers, Schema).Map(["hôm qua", "SP1", "", "abc", null], 7, errors);

        row.Should().BeNull();
        errors.Total.Should().Be(3);
        errors.ToReport().Errors.Should().BeEquivalentTo(new[]
        {
            new RowError(7, "Ngày", "hôm qua", "Ngày không hợp lệ"),
            new RowError(7, "Doanh thu", null, "Thiếu giá trị bắt buộc"),
            new RowError(7, "SL", "abc", "Không phải số hợp lệ")
        });
    }

    [Fact]
    public void Rejects_numbers_that_do_not_fit_the_columns()
    {
        // revenue numeric(18,2) < 1e16, quantity numeric(18,4) < 1e14 — vd. người dùng map nhầm cột mã số vào doanh thu.
        var errors = new ImportErrorCollector();
        var row = new RowMapper(Headers, Schema).Map(["05/03/2026", "SP1", "12345678901234567", "123456789012345", null], 4, errors);

        row.Should().BeNull();
        errors.ToReport().Errors.Select(e => (e.Column, e.Message)).Should().BeEquivalentTo(new[]
        {
            ("Doanh thu", "Giá trị quá lớn"),
            ("SL", "Giá trị quá lớn")
        });
    }

    [Fact]
    public void Rejects_nul_characters_in_text_and_extra_columns()
    {
        var errors = new ImportErrorCollector();
        new RowMapper(Headers, Schema).Map(["05/03/2026", "SP\01", "1", null, "ghi\0chú"], 5, errors);

        errors.ToReport().Errors.Select(e => e.Column).Should().BeEquivalentTo(["Mã SP", "Ghi chú"]);
        errors.ToReport().Errors.Should().OnlyContain(e => e.Message == "Chứa ký tự không hợp lệ");
    }

    [Fact]
    public void Rejects_text_longer_than_limit()
    {
        var errors = new ImportErrorCollector();
        new RowMapper(Headers, Schema).Map(["05/03/2026", new string('x', 501), "1", null, null], 3, errors);

        errors.ToReport().Errors.Should().ContainSingle(e => e.Column == "Mã SP" && e.Message.Contains("500"));
    }

    [Fact]
    public void Error_collector_counts_all_but_stores_up_to_limit()
    {
        var errors = new ImportErrorCollector(maxStored: 2);
        for (var i = 0; i < 5; i++)
            errors.Add(new RowError(i, null, null, "x"));

        errors.Total.Should().Be(5);
        errors.ToReport().Errors.Should().HaveCount(2);
        errors.ToReport().TotalErrors.Should().Be(5);
    }

    [Fact]
    public void Mapping_to_missing_column_is_a_file_error()
    {
        var act = () => new RowMapper(["Ngày"], Schema);

        act.Should().Throw<InvalidDatasetFileException>().WithMessage("*Mã SP*");
    }

    [Theory]
    [InlineData(new object?[] { null, "", "  " }, true)]
    [InlineData(new object?[] { null, "x" }, false)]
    [InlineData(new object?[] { 0d }, false)]
    public void Blank_rows(object?[] cells, bool blank) => RowMapper.IsBlank(cells).Should().Be(blank);
}
