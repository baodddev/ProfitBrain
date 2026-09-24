using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.UnitTests.Datasets;

public class SchemaRulesTests
{
    private static DatasetSchema Schema(Dictionary<string, string> columns, string[]? extra = null,
        string culture = "vi-VN", string? dateFormat = null) => new(culture, dateFormat, columns, extra ?? []);

    [Fact]
    public void Valid_mapping_has_no_errors()
    {
        var schema = Schema(new() { ["txn_date"] = "Ngày", ["revenue"] = "Doanh thu" }, ["Ghi chú"]);

        SchemaRules.Validate(schema, ["Ngày", "Doanh thu", "Ghi chú"]).Should().BeEmpty();
    }

    [Fact]
    public void Missing_required_fields_are_reported_per_field()
    {
        var errors = SchemaRules.Validate(Schema(new() { ["product_code"] = "Mã" }), null);

        errors.Select(e => e.Property).Should().BeEquivalentTo(["columns.txn_date", "columns.revenue"]);
    }

    [Fact]
    public void Unknown_field_duplicate_column_and_missing_header_are_reported()
    {
        var schema = Schema(new() { ["txn_date"] = "Ngày", ["revenue"] = "Tiền", ["cost"] = "tiền", ["bogus"] = "X" },
            ["Không có"]);

        var errors = SchemaRules.Validate(schema, ["Ngày", "Tiền", "X"]);

        errors.Should().Contain(e => e.Property == "columns.bogus");
        errors.Should().Contain(e => e.Property == "columns" && e.Message.Contains("Tiền"));
        errors.Should().Contain(e => e.Property == "extraColumns" && e.Message.Contains("Không có"));
    }

    [Fact]
    public void Invalid_culture_and_date_format_are_reported()
    {
        var errors = SchemaRules.Validate(
            Schema(new() { ["txn_date"] = "Ngày", ["revenue"] = "DT" }, culture: "xx-NOPE", dateFormat: "abc"), null);

        errors.Select(e => e.Property).Should().BeEquivalentTo(["culture", "dateFormat"]);
    }

    [Fact]
    public void Normalize_trims_and_fills_defaults()
    {
        var normalized = SchemaRules.Normalize(new DatasetSchema(" ", " ", new Dictionary<string, string>
        {
            [" revenue "] = " Doanh thu "
        }, null!));

        normalized.Culture.Should().Be("vi-VN");
        normalized.DateFormat.Should().BeNull();
        normalized.Columns.Should().Equal(new Dictionary<string, string> { ["revenue"] = "Doanh thu" });
        normalized.ExtraColumns.Should().BeEmpty();
    }
}
