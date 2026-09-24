using Microsoft.AspNetCore.Authorization;
using OpenIddict.Validation.AspNetCore;

namespace ProfitBrain.Api.Authorization;

public static class ProfitBrainClaims
{
    public const string TenantId = "tenant_id";
}

public static class Scopes
{
    public const string Api = "api";
    public const string Analysis = "analysis";
}

public static class Policies
{
    public const string PermissionPrefix = "perm:";

    public static string Permission(string permission) => PermissionPrefix + permission;
}

public sealed class AuthOptions
{
    public const string SectionName = "Auth";

    /// <summary>URL của Authorization Server, vd. https://auth.profitbrain.vn/.</summary>
    public string Issuer { get; set; } = string.Empty;

    public string Audience { get; set; } = "profitbrain-api";
}

internal static class AuthorizationSetup
{
    public static IServiceCollection AddApiAuthentication(this IServiceCollection services, IConfiguration configuration)
    {
        var auth = configuration.GetSection(AuthOptions.SectionName).Get<AuthOptions>() ?? new AuthOptions();
        if (string.IsNullOrWhiteSpace(auth.Issuer))
            throw new InvalidOperationException("Thiếu cấu hình Auth:Issuer.");

        services.AddOpenIddict()
            .AddValidation(o =>
            {
                o.SetIssuer(auth.Issuer);
                o.AddAudiences(auth.Audience);
                o.UseSystemNetHttp(); // tải JWKS qua discovery document
                o.UseAspNetCore();
                o.AddEventHandler(AuthServerUnavailableHandler.Descriptor);
            });

        services.AddAuthentication(OpenIddictValidationAspNetCoreDefaults.AuthenticationScheme);
        return services;
    }

    public static IServiceCollection AddApiAuthorization(this IServiceCollection services)
    {
        services.AddAuthorization(o =>
        {
            // Mặc định mọi endpoint yêu cầu đăng nhập và thuộc một tenant.
            var tenantUser = new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .RequireClaim(ProfitBrainClaims.TenantId)
                .Build();
            o.DefaultPolicy = tenantUser;
            o.FallbackPolicy = tenantUser;
        });

        services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
        services.AddScoped<IAuthorizationHandler, PermissionHandler>();
        services.AddSingleton<IAuthorizationHandler, ScopeHandler>();
        return services;
    }

    public static TBuilder RequireScope<TBuilder>(this TBuilder builder, string scope)
        where TBuilder : IEndpointConventionBuilder =>
        builder.RequireAuthorization(p => p.AddRequirements(new ScopeRequirement(scope)));

    public static TBuilder RequirePermission<TBuilder>(this TBuilder builder, string permission)
        where TBuilder : IEndpointConventionBuilder =>
        builder.RequireAuthorization(Policies.Permission(permission));
}
