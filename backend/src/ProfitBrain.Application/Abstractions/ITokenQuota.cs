namespace ProfitBrain.Application.Abstractions;

/// <summary>Bộ đếm token AI (input + output) của tenant theo ngày (<see cref="Analysis.QuotaDay"/>).</summary>
public interface ITokenQuota
{
    Task<long> GetUsedAsync(Guid tenantId, DateOnly day, CancellationToken ct);

    Task AddAsync(Guid tenantId, DateOnly day, long tokens, CancellationToken ct);
}
