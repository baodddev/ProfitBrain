using ProfitBrain.Application.Analytics;

namespace ProfitBrain.UnitTests.Analytics;

public class AlertRuleTests
{
    private static readonly DateOnly January2025 = new(2025, 1, 1);

    [Fact]
    public void Expected_is_target_times_full_days_elapsed() =>
        AlertRule.ExpectedToDate(3100, January2025, new DateOnly(2025, 1, 11)).Should().Be(1000);

    [Fact]
    public void First_day_has_no_expectation() =>
        AlertRule.ExpectedToDate(3100, January2025, new DateOnly(2025, 1, 1)).Should().BeNull();

    [Fact]
    public void Other_month_has_no_expectation() =>
        AlertRule.ExpectedToDate(3100, January2025, new DateOnly(2025, 2, 3)).Should().BeNull();

    [Fact]
    public void Uses_days_in_that_month() =>
        AlertRule.ExpectedToDate(2800, new DateOnly(2026, 2, 1), new DateOnly(2026, 2, 15)).Should().Be(1400);

    [Fact]
    public void Only_additive_kpis_are_targetable() =>
        AlertRule.TargetableKpis.Should().Equal("revenue", "gross_profit", "orders", "units");
}
