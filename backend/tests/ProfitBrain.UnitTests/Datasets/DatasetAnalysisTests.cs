using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.UnitTests.Datasets;

public class DatasetAnalysisTests
{
    [Fact]
    public void Builds_suggestion_with_detected_date_format_and_text_samples()
    {
        var detected = DatasetAnalysis.Build(
            ["Ngày", "Doanh thu", "Ghi chú"],
            [["05/03/2026", 1500000d, null], ["25/12/2025", "2.000", "  quen  "]],
            "vi-VN");

        detected.Headers.Should().Equal("Ngày", "Doanh thu", "Ghi chú");
        detected.SuggestedMapping.Culture.Should().Be("vi-VN");
        detected.SuggestedMapping.DateFormat.Should().Be("d/M/yyyy");
        detected.SuggestedMapping.Columns.Should().BeEquivalentTo(
            new Dictionary<string, string> { ["txn_date"] = "Ngày", ["revenue"] = "Doanh thu" });
        detected.SuggestedMapping.ExtraColumns.Should().BeEmpty();
        detected.SampleRows.Should().HaveCount(2);
        detected.SampleRows[0].Should().Equal("05/03/2026", "1500000", null);
        detected.SampleRows[1].Should().Equal("25/12/2025", "2.000", "quen");
    }

    [Fact]
    public void Without_date_column_there_is_no_date_format()
    {
        var detected = DatasetAnalysis.Build(["A", "B"], [["x"]], "vi-VN");

        detected.SuggestedMapping.DateFormat.Should().BeNull();
        detected.SampleRows[0].Should().Equal("x", null);
    }
}
