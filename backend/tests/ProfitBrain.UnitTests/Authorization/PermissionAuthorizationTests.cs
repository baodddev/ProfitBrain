using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;
using NSubstitute;
using ProfitBrain.Api.Authorization;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.UnitTests.Authorization;

public class PermissionAuthorizationTests
{
    private static readonly Guid TenantId = Guid.NewGuid();

    [Fact]
    public async Task Policy_provider_builds_permission_policy_from_prefixed_name()
    {
        var provider = new PermissionPolicyProvider(Options.Create(new AuthorizationOptions()));

        var policy = await provider.GetPolicyAsync("perm:dataset.write");

        policy.Should().NotBeNull();
        policy!.Requirements.OfType<PermissionRequirement>().Should().ContainSingle()
            .Which.Permission.Should().Be("dataset.write");
    }

    [Fact]
    public async Task Policy_provider_falls_back_to_registered_policies()
    {
        var options = new AuthorizationOptions();
        options.AddPolicy("custom", p => p.RequireRole("X"));
        var provider = new PermissionPolicyProvider(Options.Create(options));

        (await provider.GetPolicyAsync("custom")).Should().NotBeNull();
        (await provider.GetPolicyAsync("unknown")).Should().BeNull();
    }

    [Fact]
    public async Task Handler_succeeds_when_role_grants_permission()
    {
        var permissions = Substitute.For<IPermissionService>();
        permissions.HasAsync(TenantId, Arg.Is<IEnumerable<string>>(r => r.Contains("Analyst")), "dataset.write")
            .Returns(true);

        var context = await HandleAsync(permissions, User(TenantId, "Analyst"), "dataset.write");

        context.HasSucceeded.Should().BeTrue();
    }

    [Fact]
    public async Task Handler_fails_when_permission_not_granted()
    {
        var permissions = Substitute.For<IPermissionService>();

        var context = await HandleAsync(permissions, User(TenantId, "Viewer"), "dataset.write");

        context.HasSucceeded.Should().BeFalse();
    }

    [Fact]
    public async Task Handler_fails_without_tenant_claim()
    {
        var permissions = Substitute.For<IPermissionService>();
        permissions.HasAsync(default, default!, default!).ReturnsForAnyArgs(true);
        var principal = new ClaimsPrincipal(new ClaimsIdentity([new Claim("role", "Admin")], "test"));

        var context = await HandleAsync(permissions, principal, "user.manage");

        context.HasSucceeded.Should().BeFalse();
    }

    [Theory]
    [InlineData("oi_scp", "api", true)]
    [InlineData("scope", "openid api offline_access", true)]
    [InlineData("scope", "openid analysis", false)]
    public async Task Scope_handler_checks_granted_scopes(string claimType, string value, bool expected)
    {
        var requirement = new ScopeRequirement("api");
        var principal = new ClaimsPrincipal(new ClaimsIdentity([new Claim(claimType, value)], "test"));
        var context = new AuthorizationHandlerContext([requirement], principal, null);

        await new ScopeHandler().HandleAsync(context);

        context.HasSucceeded.Should().Be(expected);
    }

    private static async Task<AuthorizationHandlerContext> HandleAsync(IPermissionService permissions,
        ClaimsPrincipal principal, string permission)
    {
        var requirement = new PermissionRequirement(permission);
        var context = new AuthorizationHandlerContext([requirement], principal, null);
        await new PermissionHandler(permissions).HandleAsync(context);
        return context;
    }

    private static ClaimsPrincipal User(Guid tenantId, params string[] roles) =>
        new(new ClaimsIdentity(
            [new Claim("tenant_id", tenantId.ToString()), .. roles.Select(r => new Claim("role", r))],
            "test"));
}
