using ProfitBrain.Application.Analytics;

namespace ProfitBrain.UnitTests.Analytics;

public class KpiMathTests
{
    [Fact]
    public void Compute_matches_agent_formulas()
    {
        var k = KpiMath.Compute(new KpiTotals(3000m, 1500m, 3, 6m, 30m)).ToDictionary(x => x.Code, x => x.Value);

        k.Keys.Should().Equal("revenue", "gross_profit", "gross_margin_pct", "orders", "units", "discount", "avg_order_value");
        k["revenue"].Should().Be(3000m);
        k["gross_profit"].Should().Be(1500m);
        k["gross_margin_pct"].Should().Be(50.00m);
        k["orders"].Should().Be(3);
        k["units"].Should().Be(6m);
        k["discount"].Should().Be(30m);
        k["avg_order_value"].Should().Be(1000.00m);
    }

    [Fact]
    public void Compute_empty_period_has_no_division_by_zero() =>
        KpiMath.Compute(new KpiTotals(0, 0, 0, 0, 0)).Should().OnlyContain(x => x.Value == 0);

    [Fact]
    public void Margin_rounds_to_two_decimals() =>
        KpiMath.Compute(new KpiTotals(3m, 1m, 1, 0, 0)).Single(x => x.Code == "gross_margin_pct").Value.Should().Be(33.33m);

    [Fact]
    public void Previous_period_has_same_length_and_ends_before_from() =>
        KpiMath.PreviousPeriod(new DateOnly(2025, 1, 1), new DateOnly(2025, 2, 28))
            .Should().Be((new DateOnly(2024, 11, 3), new DateOnly(2024, 12, 31)));

    [Fact]
    public void Previous_period_of_single_day_is_the_day_before() =>
        KpiMath.PreviousPeriod(new DateOnly(2025, 3, 1), new DateOnly(2025, 3, 1))
            .Should().Be((new DateOnly(2025, 2, 28), new DateOnly(2025, 2, 28)));
}
