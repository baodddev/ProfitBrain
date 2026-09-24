using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;
using ProfitBrain.Application.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace ProfitBrain.Api.Authorization;

public sealed record PermissionRequirement(string Permission) : IAuthorizationRequirement;

/// <summary>Policy động: "perm:dataset.write" → <see cref="PermissionRequirement"/>("dataset.write").</summary>
internal sealed class PermissionPolicyProvider(IOptions<AuthorizationOptions> options)
    : DefaultAuthorizationPolicyProvider(options)
{
    public override async Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (policyName.StartsWith(Policies.PermissionPrefix, StringComparison.Ordinal))
        {
            return new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .AddRequirements(new PermissionRequirement(policyName[Policies.PermissionPrefix.Length..]))
                .Build();
        }

        return await base.GetPolicyAsync(policyName);
    }
}

internal sealed class PermissionHandler(IPermissionService permissions) : AuthorizationHandler<PermissionRequirement>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context,
        PermissionRequirement requirement)
    {
        if (!Guid.TryParse(context.User.FindFirstValue(ProfitBrainClaims.TenantId), out var tenantId))
            return;

        var roles = context.User.FindAll(Claims.Role).Select(c => c.Value);
        if (await permissions.HasAsync(tenantId, roles, requirement.Permission))
            context.Succeed(requirement);
    }
}
