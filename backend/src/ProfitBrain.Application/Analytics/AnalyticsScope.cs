using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Distributed;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Analytics;

/// <summary>Bộ lọc chung của KPI/metrics: một dataset, một khoảng ngày (bao gồm hai đầu), tuỳ chọn khu vực.</summary>
public interface IAnalyticsFilter
{
    Guid DatasetId { get; }
    DateOnly From { get; }
    DateOnly To { get; }
    string? Region { get; }
}

internal static class AnalyticsFilterRules
{
    public const int MaxRangeDays = 3660;

    public static void ApplyAnalyticsFilterRules<T>(this AbstractValidator<T> validator) where T : IAnalyticsFilter
    {
        validator.RuleFor(x => x.DatasetId).NotEmpty().OverridePropertyName("datasetId");
        validator.RuleFor(x => x.From).LessThanOrEqualTo(x => x.To)
            .WithMessage("Ngày bắt đầu phải trước ngày kết thúc.").OverridePropertyName("from");
        validator.RuleFor(x => x.To.DayNumber - x.From.DayNumber).LessThanOrEqualTo(MaxRangeDays)
            .WithMessage("Khoảng thời gian tối đa 10 năm.").OverridePropertyName("to");
        validator.RuleFor(x => x.Region).MaximumLength(500).OverridePropertyName("region");
    }
}

public static class AnalyticsCacheKey
{
    /// <summary>Key chứa version hiện hành: upload version mới thì key tự đổi, không cần xoá cache.</summary>
    public static string For(Guid tenantId, Guid versionId, object query)
    {
        var payload = query.GetType().Name + JsonSerializer.Serialize(query, query.GetType());
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(payload)));
        return $"tenant:{tenantId}:dsv:{versionId}:{hash}";
    }
}

/// <summary>Đọc view current_sales theo dataset của tenant hiện tại, cache kết quả theo version.</summary>
internal sealed class AnalyticsScope(IApplicationDbContext db, ICurrentUser user, IDistributedCache cache)
{
    private static readonly DistributedCacheEntryOptions CacheEntry =
        new() { AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(1) };

    public async Task<Guid> CurrentVersionAsync(Guid datasetId, CancellationToken ct)
    {
        var dataset = await db.Datasets.AsNoTracking().Where(d => d.Id == datasetId)
            .Select(d => new { d.CurrentVersionId }).FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("dataset", datasetId);
        return dataset.CurrentVersionId ?? throw new ConflictException("Dataset chưa có dữ liệu sẵn sàng.");
    }

    public IQueryable<CurrentSale> Sales(IAnalyticsFilter filter, DateOnly from, DateOnly to)
    {
        var sales = db.CurrentSales.AsNoTracking()
            .Where(s => s.DatasetId == filter.DatasetId && s.TxnDate >= from && s.TxnDate <= to);
        // So khớp chính xác như agent (/report: region = :region).
        return filter.Region is { } region ? sales.Where(s => s.Region == region) : sales;
    }

    public async Task<T> CachedAsync<T>(Guid versionId, object query, Func<Task<T>> compute, CancellationToken ct)
    {
        var key = AnalyticsCacheKey.For(user.TenantId, versionId, query);
        if (await cache.GetStringAsync(key, ct) is { } hit)
            return JsonSerializer.Deserialize<T>(hit)!;

        var result = await compute();
        await cache.SetStringAsync(key, JsonSerializer.Serialize(result), CacheEntry, ct);
        return result;
    }
}
