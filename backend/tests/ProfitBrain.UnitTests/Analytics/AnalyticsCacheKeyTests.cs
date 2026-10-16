using ProfitBrain.Application.Analytics;

namespace ProfitBrain.UnitTests.Analytics;

public class AnalyticsCacheKeyTests
{
    private static readonly Guid Tenant = Guid.NewGuid();
    private static readonly Guid Version = Guid.NewGuid();
    private static readonly Guid Dataset = Guid.NewGuid();

    private static GetKpiSummaryQuery Query(string? region = null) =>
        new(Dataset, new DateOnly(2025, 1, 1), new DateOnly(2025, 2, 28), region);

    [Fact]
    public void Key_contains_tenant_and_version()
    {
        AnalyticsCacheKey.For(Tenant, Version, Query()).Should().StartWith($"tenant:{Tenant}:dsv:{Version}:");
    }

    [Fact]
    public void Same_query_gives_same_key() =>
        AnalyticsCacheKey.For(Tenant, Version, Query("Nam")).Should().Be(AnalyticsCacheKey.For(Tenant, Version, Query("Nam")));

    [Fact]
    public void Key_differs_by_query_and_version()
    {
        var key = AnalyticsCacheKey.For(Tenant, Version, Query());

        AnalyticsCacheKey.For(Tenant, Version, Query("Nam")).Should().NotBe(key);
        AnalyticsCacheKey.For(Tenant, Guid.NewGuid(), Query()).Should().NotBe(key);
    }
}
