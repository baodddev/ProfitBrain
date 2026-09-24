using System.Security.Claims;
using ProfitBrain.Api.Authorization;
using ProfitBrain.Application.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace ProfitBrain.Api.Services;

/// <summary>Đọc user/tenant từ access token của request hiện tại. Filter tenant luôn bật trong API.</summary>
internal sealed class HttpCurrentUser(IHttpContextAccessor accessor) : ICurrentUser, ITenantContext
{
    private ClaimsPrincipal? Principal => accessor.HttpContext?.User;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated == true;

    public Guid UserId => ParseGuid(Claims.Subject) ?? Guid.Empty;

    public Guid TenantId => ParseGuid(ProfitBrainClaims.TenantId) ?? Guid.Empty;

    public IReadOnlyList<string> Roles =>
        Principal?.FindAll(Claims.Role).Select(c => c.Value).ToList() ?? [];

    // Không có tenant → null → filter không khớp dòng nào.
    Guid? ITenantContext.TenantId => IsAuthenticated ? ParseGuid(ProfitBrainClaims.TenantId) : null;

    public bool IsFilterEnabled => true;

    private Guid? ParseGuid(string claimType) =>
        Guid.TryParse(Principal?.FindFirstValue(claimType), out var value) ? value : null;
}
