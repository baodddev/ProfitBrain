using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using OpenIddict.Abstractions;
using SystemRoles = ProfitBrain.Domain.Authorization.SystemRoles;
using ProfitBrain.Domain.Tenants;
using ProfitBrain.Domain.Users;
using ProfitBrain.Infrastructure.Persistence;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace ProfitBrain.Identity.Seed;

/// <summary>
/// Chạy khi khởi động: (dev) migrate DB → đăng ký client/scope OpenIddict → (dev) tạo tenant + admin mẫu.
/// Production chạy migration bằng EF bundle riêng trước khi deploy (mục 13).
/// </summary>
internal sealed class StartupSeeder(
    IServiceProvider services,
    IHostEnvironment environment,
    IOptions<ClientOptions> clients,
    IOptions<DevSeedOptions> devSeed,
    IConfiguration configuration,
    ILogger<StartupSeeder> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await using var scope = services.CreateAsyncScope();
        var sp = scope.ServiceProvider;

        if (environment.IsDevelopment())
        {
            // Migrate bằng role owner; ứng dụng chạy bằng role thường để RLS có hiệu lực.
            var app = configuration.GetConnectionString("Postgres")!;
            await DatabaseMigrator.MigrateAsync(configuration.GetConnectionString("PostgresAdmin") ?? app, app,
                configuration.GetConnectionString("PostgresAgent"), cancellationToken);
        }

        await SeedScopesAsync(sp.GetRequiredService<IOpenIddictScopeManager>(), cancellationToken);
        await SeedApplicationsAsync(sp.GetRequiredService<IOpenIddictApplicationManager>(), cancellationToken);
        await RemoveLegacyAsync(sp.GetRequiredService<IOpenIddictApplicationManager>(),
            sp.GetRequiredService<IOpenIddictScopeManager>(), cancellationToken);

        if (environment.IsDevelopment() && devSeed.Value.Enabled)
            await SeedDemoTenantAsync(sp, cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    private static async Task SeedScopesAsync(IOpenIddictScopeManager manager, CancellationToken ct)
    {
        (string Name, string DisplayName, string Resource)[] scopes =
        [
            (ApiScopes.Api, "Truy cập ProfitBrain API", ApiResources.Api),
            (ApiScopes.Analysis, "Phân tích với AI Agent", ApiResources.Api),
            (ApiScopes.ApiSystem, "Tác vụ hệ thống", ApiResources.Api)
        ];

        foreach (var (name, displayName, resource) in scopes)
        {
            var descriptor = new OpenIddictScopeDescriptor { Name = name, DisplayName = displayName, Resources = { resource } };
            var existing = await manager.FindByNameAsync(name, ct);
            if (existing is null)
                await manager.CreateAsync(descriptor, ct);
            else
                await manager.UpdateAsync(existing, descriptor, ct);
        }
    }

    private async Task SeedApplicationsAsync(IOpenIddictApplicationManager manager, CancellationToken ct)
    {
        var options = clients.Value;

        var spa = new OpenIddictApplicationDescriptor
        {
            ClientId = ClientIds.Spa,
            ClientType = ClientTypes.Public,
            ConsentType = ConsentTypes.Implicit,
            DisplayName = "ProfitBrain Web",
            Permissions =
            {
                Permissions.Endpoints.Authorization,
                Permissions.Endpoints.Token,
                Permissions.Endpoints.EndSession,
                Permissions.Endpoints.Revocation,
                Permissions.GrantTypes.AuthorizationCode,
                Permissions.GrantTypes.RefreshToken,
                Permissions.ResponseTypes.Code,
                Permissions.Scopes.Email,
                Permissions.Scopes.Profile,
                Permissions.Prefixes.Scope + ApiScopes.Api,
                Permissions.Prefixes.Scope + ApiScopes.Analysis
            },
            Requirements = { Requirements.Features.ProofKeyForCodeExchange }
        };
        foreach (var uri in options.Spa.RedirectUris)
            spa.RedirectUris.Add(new Uri(uri));
        foreach (var uri in options.Spa.PostLogoutRedirectUris)
            spa.PostLogoutRedirectUris.Add(new Uri(uri));
        await UpsertAsync(manager, spa, ct);

        await UpsertConfidentialAsync(manager, ClientIds.Worker, "ProfitBrain Worker", options.Worker.Secret,
            ApiScopes.ApiSystem, ct);
    }

    /// <summary>
    /// Spec agent-integration D2: backend gọi agent bằng X-API-Key, agent không gọi ngược lại nên bỏ client OAuth
    /// và scope internal.data. Gỡ cả bản đã seed ở DB cũ để không còn client credentials dùng được.
    /// </summary>
    private async Task RemoveLegacyAsync(IOpenIddictApplicationManager apps, IOpenIddictScopeManager scopes,
        CancellationToken ct)
    {
        if (await apps.FindByClientIdAsync("profitbrain-ai-agent", ct) is { } client)
        {
            await apps.DeleteAsync(client, ct);
            logger.LogInformation("Đã gỡ client OAuth cũ {ClientId}", "profitbrain-ai-agent");
        }
        if (await scopes.FindByNameAsync("internal.data", ct) is { } scope)
        {
            await scopes.DeleteAsync(scope, ct);
            logger.LogInformation("Đã gỡ scope cũ {Scope}", "internal.data");
        }
    }

    private async Task UpsertConfidentialAsync(IOpenIddictApplicationManager manager, string clientId,
        string displayName, string? secret, string scope, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(secret))
        {
            logger.LogWarning("Bỏ qua client {ClientId}: chưa cấu hình secret (Clients__...__Secret)", clientId);
            return;
        }

        await UpsertAsync(manager, new OpenIddictApplicationDescriptor
        {
            ClientId = clientId,
            ClientSecret = secret,
            ClientType = ClientTypes.Confidential,
            DisplayName = displayName,
            Permissions =
            {
                Permissions.Endpoints.Token,
                Permissions.GrantTypes.ClientCredentials,
                Permissions.Prefixes.Scope + scope
            }
        }, ct);
    }

    private static async Task UpsertAsync(IOpenIddictApplicationManager manager,
        OpenIddictApplicationDescriptor descriptor, CancellationToken ct)
    {
        var existing = await manager.FindByClientIdAsync(descriptor.ClientId!, ct);
        if (existing is null)
            await manager.CreateAsync(descriptor, ct);
        else
            await manager.UpdateAsync(existing, descriptor, ct);
    }

    private async Task SeedDemoTenantAsync(IServiceProvider sp, CancellationToken ct)
    {
        var options = devSeed.Value;
        var db = sp.GetRequiredService<AppDbContext>();
        var userManager = sp.GetRequiredService<UserManager<User>>();
        var clock = sp.GetRequiredService<TimeProvider>();

        if (string.IsNullOrWhiteSpace(options.AdminEmail) || await userManager.FindByEmailAsync(options.AdminEmail) is not null)
            return;

        if (string.IsNullOrWhiteSpace(options.AdminPassword))
        {
            logger.LogWarning("Bỏ qua tạo admin mẫu: chưa cấu hình Seed__AdminPassword trong .env");
            return;
        }

        var tenant = new Tenant(Guid.NewGuid(), options.TenantName, TenantPlan.Pro, clock.GetUtcNow());
        db.Tenants.Add(tenant);

        var admin = new User
        {
            Id = Guid.NewGuid(),
            TenantId = tenant.Id,
            UserName = options.AdminEmail,
            Email = options.AdminEmail,
            EmailConfirmed = true,
            FullName = "Demo Admin",
            Status = UserStatus.Active,
            LockoutEnabled = true,
            CreatedAt = clock.GetUtcNow()
        };
        db.UserRoles.Add(new IdentityUserRole<Guid> { UserId = admin.Id, RoleId = SystemRoles.AdminId });

        var result = await userManager.CreateAsync(admin, options.AdminPassword);
        if (!result.Succeeded)
            throw new InvalidOperationException("Không tạo được admin mẫu: " +
                string.Join("; ", result.Errors.Select(e => e.Description)));

        logger.LogInformation("Đã tạo tenant mẫu {Tenant} với admin {Email}", tenant.Name, admin.Email);
    }
}
