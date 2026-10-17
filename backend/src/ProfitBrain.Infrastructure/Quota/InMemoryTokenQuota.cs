using System.Collections.Concurrent;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Quota;

/// <summary>Khi không cấu hình Redis (dev, test): đếm trong bộ nhớ của từng process.</summary>
internal sealed class InMemoryTokenQuota : ITokenQuota
{
    private readonly ConcurrentDictionary<(Guid, DateOnly), long> _used = new();

    public Task<long> GetUsedAsync(Guid tenantId, DateOnly day, CancellationToken ct) =>
        Task.FromResult(_used.GetValueOrDefault((tenantId, day)));

    public Task AddAsync(Guid tenantId, DateOnly day, long tokens, CancellationToken ct)
    {
        _used.AddOrUpdate((tenantId, day), tokens, (_, used) => used + tokens);
        return Task.CompletedTask;
    }
}
