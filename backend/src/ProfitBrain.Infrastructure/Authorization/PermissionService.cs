using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Distributed;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Authorization;

/// <summary>
/// Permission không nằm trong token (mục 10.4): nạp theo role từ DB, cache 5 phút,
/// xóa cache khi role thay đổi.
/// </summary>
internal sealed class PermissionService(IApplicationDbContext db, IDistributedCache cache) : IPermissionService
{
    private static readonly DistributedCacheEntryOptions CacheOptions =
        new() { AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5) };

    public async Task<IReadOnlySet<string>> GetPermissionsAsync(Guid tenantId, IEnumerable<string> roles,
        CancellationToken cancellationToken = default)
    {
        var result = new HashSet<string>(StringComparer.Ordinal);
        foreach (var role in roles.Select(r => r.ToUpperInvariant()).Distinct())
            result.UnionWith(await GetRolePermissionsAsync(tenantId, role, cancellationToken));
        return result;
    }

    public async Task<bool> HasAsync(Guid tenantId, IEnumerable<string> roles, string permission,
        CancellationToken cancellationToken = default) =>
        (await GetPermissionsAsync(tenantId, roles, cancellationToken)).Contains(permission);

    public Task InvalidateRoleAsync(Guid tenantId, string roleName, CancellationToken cancellationToken = default) =>
        cache.RemoveAsync(Key(tenantId, roleName.ToUpperInvariant()), cancellationToken);

    private async Task<string[]> GetRolePermissionsAsync(Guid tenantId, string normalizedRole,
        CancellationToken cancellationToken)
    {
        var key = Key(tenantId, normalizedRole);
        var cached = await cache.GetStringAsync(key, cancellationToken);
        if (cached is not null)
            return JsonSerializer.Deserialize<string[]>(cached) ?? [];

        // Bỏ filter tenant vì tenantId được truyền tường minh (handler có thể chạy ngoài ngữ cảnh HTTP).
        var codes = await db.Roles.IgnoreQueryFilters()
            .Where(r => r.NormalizedName == normalizedRole && (r.TenantId == null || r.TenantId == tenantId))
            .Join(db.RolePermissions, r => r.Id, rp => rp.RoleId, (r, rp) => rp.PermissionId)
            .Join(db.Permissions, id => id, p => p.Id, (id, p) => p.Code)
            .Distinct()
            .ToArrayAsync(cancellationToken);

        await cache.SetStringAsync(key, JsonSerializer.Serialize(codes), CacheOptions, cancellationToken);
        return codes;
    }

    private static string Key(Guid tenantId, string normalizedRole) => $"perm:{tenantId:N}:{normalizedRole}";
}
