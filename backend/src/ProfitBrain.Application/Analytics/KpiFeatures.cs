using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Analytics;

public sealed record KpiTotals(decimal Revenue, decimal GrossProfit, int Orders, decimal Units, decimal Discount);

public sealed record KpiValueDto(string Code, decimal Value, decimal Previous);

public sealed record KpiSummaryDto(DateOnly From, DateOnly To, DateOnly PreviousFrom, DateOnly PreviousTo,
    IReadOnlyList<KpiValueDto> Kpis);

/// <summary>7 KPI cố định, đúng công thức của AI Agent (business-analytics-agent/app/report.py).</summary>
public static class KpiMath
{
    public static IReadOnlyList<(string Code, decimal Value)> Compute(KpiTotals t) =>
    [
        ("revenue", Round(t.Revenue)),
        ("gross_profit", Round(t.GrossProfit)),
        ("gross_margin_pct", t.Revenue == 0 ? 0 : Round(100 * t.GrossProfit / t.Revenue)),
        ("orders", t.Orders),
        ("units", Round(t.Units)),
        ("discount", Round(t.Discount)),
        ("avg_order_value", t.Orders == 0 ? 0 : Round(t.Revenue / t.Orders))
    ];

    /// <summary>Kỳ trước cùng độ dài, kết thúc ngay trước <paramref name="from"/>.</summary>
    public static (DateOnly From, DateOnly To) PreviousPeriod(DateOnly from, DateOnly to)
    {
        var previousTo = from.AddDays(-1);
        return (previousTo.AddDays(-(to.DayNumber - from.DayNumber)), previousTo);
    }

    private static decimal Round(decimal v) => Math.Round(v, 2);
}

public sealed record GetKpiSummaryQuery(Guid DatasetId, DateOnly From, DateOnly To, string? Region)
    : IRequest<KpiSummaryDto>, IAnalyticsFilter;

internal sealed class GetKpiSummaryValidator : AbstractValidator<GetKpiSummaryQuery>
{
    public GetKpiSummaryValidator() => this.ApplyAnalyticsFilterRules();
}

internal sealed class GetKpiSummaryHandler(AnalyticsScope scope) : IRequestHandler<GetKpiSummaryQuery, KpiSummaryDto>
{
    public async Task<KpiSummaryDto> Handle(GetKpiSummaryQuery request, CancellationToken cancellationToken)
    {
        var versionId = await scope.CurrentVersionAsync(request.DatasetId, cancellationToken);
        return await scope.CachedAsync(versionId, request, async () =>
        {
            var (previousFrom, previousTo) = KpiMath.PreviousPeriod(request.From, request.To);
            var current = KpiMath.Compute(await TotalsAsync(request, request.From, request.To, cancellationToken));
            var previous = KpiMath.Compute(await TotalsAsync(request, previousFrom, previousTo, cancellationToken));
            return new KpiSummaryDto(request.From, request.To, previousFrom, previousTo,
                current.Zip(previous, (c, p) => new KpiValueDto(c.Code, c.Value, p.Value)).ToList());
        }, cancellationToken);
    }

    private Task<KpiTotals> TotalsAsync(IAnalyticsFilter filter, DateOnly from, DateOnly to, CancellationToken ct) =>
        KpiQueries.TotalsAsync(scope.Sales(filter, from, to), ct);
}

public static class KpiQueries
{
    /// <summary>Tổng để tính 7 KPI (cùng công thức với agent); không có dòng nào → toàn 0.</summary>
    public static async Task<KpiTotals> TotalsAsync(IQueryable<CurrentSale> sales, CancellationToken ct) =>
        await sales
            .GroupBy(_ => 1)
            .Select(g => new KpiTotals(
                g.Sum(s => s.Revenue),
                g.Sum(s => s.Revenue - (s.Cost ?? 0)),
                g.Count(),
                g.Sum(s => s.Quantity) ?? 0,
                g.Sum(s => s.Discount) ?? 0))
            .FirstOrDefaultAsync(ct)
        ?? new KpiTotals(0, 0, 0, 0, 0);
}
