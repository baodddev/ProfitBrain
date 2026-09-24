using Microsoft.AspNetCore.Authorization;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace ProfitBrain.Api.Authorization;

/// <summary>Lớp ① — scope OAuth: client có được phép gọi nhóm API này không.</summary>
public sealed record ScopeRequirement(string Scope) : IAuthorizationRequirement;

internal sealed class ScopeHandler : AuthorizationHandler<ScopeRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, ScopeRequirement requirement)
    {
        // OpenIddict chuyển claim "scope" của JWT thành các claim oi_scp; kiểm tra cả dạng gốc cho chắc.
        var granted = context.User.HasScope(requirement.Scope) ||
                      context.User.FindAll(Claims.Scope)
                          .Any(c => c.Value.Split(' ', StringSplitOptions.RemoveEmptyEntries).Contains(requirement.Scope));

        if (granted)
            context.Succeed(requirement);

        return Task.CompletedTask;
    }
}
