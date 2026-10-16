using System.Linq.Expressions;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Analytics;

/// <summary>Một dòng metric: <c>Key</c> là kỳ ("yyyy-MM"/"yyyy-MM-dd") hoặc giá trị chiều (null = dữ liệu thiếu chiều đó).</summary>
public sealed record MetricRowDto(string? Key, decimal Revenue, decimal GrossProfit, int Orders);

public sealed record GetTimeseriesQuery(Guid DatasetId, DateOnly From, DateOnly To, string? Region,
    string Granularity = GetTimeseriesQuery.Month) : IRequest<IReadOnlyList<MetricRowDto>>, IAnalyticsFilter
{
    public const string Day = "day";
    public const string Month = "month";
    public const int MaxDailyRangeDays = 366;
}

internal sealed class GetTimeseriesValidator : AbstractValidator<GetTimeseriesQuery>
{
    public GetTimeseriesValidator()
    {
        this.ApplyAnalyticsFilterRules();
        RuleFor(x => x.Granularity).Must(g => g is GetTimeseriesQuery.Day or GetTimeseriesQuery.Month)
            .WithMessage("granularity chỉ nhận day hoặc month.").OverridePropertyName("granularity");
        RuleFor(x => x.To.DayNumber - x.From.DayNumber).LessThanOrEqualTo(GetTimeseriesQuery.MaxDailyRangeDays)
            .When(x => x.Granularity == GetTimeseriesQuery.Day)
            .WithMessage("Xem theo ngày tối đa 1 năm.").OverridePropertyName("to");
    }
}

internal sealed class GetTimeseriesHandler(AnalyticsScope scope)
    : IRequestHandler<GetTimeseriesQuery, IReadOnlyList<MetricRowDto>>
{
    public async Task<IReadOnlyList<MetricRowDto>> Handle(GetTimeseriesQuery request, CancellationToken cancellationToken)
    {
        var versionId = await scope.CurrentVersionAsync(request.DatasetId, cancellationToken);
        return await scope.CachedAsync<IReadOnlyList<MetricRowDto>>(versionId, request, async () =>
        {
            var sales = scope.Sales(request, request.From, request.To);
            // Ngày đầu kỳ làm khóa nhóm: dịch được sang SQL và sắp xếp được trước khi định dạng.
            var grouped = request.Granularity == GetTimeseriesQuery.Day
                ? sales.GroupBy(s => s.TxnDate)
                : sales.GroupBy(s => new DateOnly(s.TxnDate.Year, s.TxnDate.Month, 1));
            var rows = await grouped
                .Select(g => new { g.Key, Revenue = g.Sum(s => s.Revenue), GrossProfit = g.Sum(s => s.Revenue - (s.Cost ?? 0)), Orders = g.Count() })
                .OrderBy(r => r.Key)
                .ToListAsync(cancellationToken);
            var format = request.Granularity == GetTimeseriesQuery.Day ? "yyyy-MM-dd" : "yyyy-MM";
            return rows.Select(r => new MetricRowDto(r.Key.ToString(format), r.Revenue, r.GrossProfit, r.Orders)).ToList();
        }, cancellationToken);
    }
}

public sealed record GetBreakdownQuery(Guid DatasetId, DateOnly From, DateOnly To, string? Region, string Dimension,
    int? Limit = null) : IRequest<IReadOnlyList<MetricRowDto>>, IAnalyticsFilter
{
    public const int MaxLimit = 50;

    /// <summary>Chiều cho phép → cột của view; tên ngoài danh sách bị validator chặn, không ghép vào SQL.</summary>
    internal static readonly IReadOnlyDictionary<string, Expression<Func<CurrentSale, string?>>> Dimensions =
        new Dictionary<string, Expression<Func<CurrentSale, string?>>>
        {
            ["category"] = s => s.Category,
            ["region"] = s => s.Region,
            ["channel"] = s => s.Channel,
            ["customer_segment"] = s => s.CustomerSegment,
            ["product_name"] = s => s.ProductName
        };
}

internal sealed class GetBreakdownValidator : AbstractValidator<GetBreakdownQuery>
{
    public GetBreakdownValidator()
    {
        this.ApplyAnalyticsFilterRules();
        RuleFor(x => x.Dimension).Must(d => d is not null && GetBreakdownQuery.Dimensions.ContainsKey(d))
            .WithMessage($"dimension chỉ nhận: {string.Join(", ", GetBreakdownQuery.Dimensions.Keys)}.")
            .OverridePropertyName("dimension");
        RuleFor(x => x.Limit).InclusiveBetween(1, GetBreakdownQuery.MaxLimit).OverridePropertyName("limit");
    }
}

internal sealed class GetBreakdownHandler(AnalyticsScope scope)
    : IRequestHandler<GetBreakdownQuery, IReadOnlyList<MetricRowDto>>
{
    public async Task<IReadOnlyList<MetricRowDto>> Handle(GetBreakdownQuery request, CancellationToken cancellationToken)
    {
        var versionId = await scope.CurrentVersionAsync(request.DatasetId, cancellationToken);
        return await scope.CachedAsync<IReadOnlyList<MetricRowDto>>(versionId, request, async () =>
        {
            var rows = scope.Sales(request, request.From, request.To)
                .GroupBy(GetBreakdownQuery.Dimensions[request.Dimension])
                .Select(g => new { g.Key, Revenue = g.Sum(s => s.Revenue), GrossProfit = g.Sum(s => s.Revenue - (s.Cost ?? 0)), Orders = g.Count() })
                .OrderByDescending(r => r.Revenue).ThenBy(r => r.Key);
            var list = await (request.Limit is { } limit ? rows.Take(limit) : rows).ToListAsync(cancellationToken);
            return list.Select(r => new MetricRowDto(r.Key, r.Revenue, r.GrossProfit, r.Orders)).ToList();
        }, cancellationToken);
    }
}
