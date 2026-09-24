using System.Net.Http.Headers;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Tenants;
using ProfitBrain.Domain.Users;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.Infrastructure.Tenancy;
using Testcontainers.PostgreSql;

namespace ProfitBrain.IntegrationTests.Support;

/// <summary>API thật + PostgreSQL thật (Testcontainers) + migration thật; chỉ thay phần xác thực.</summary>
public sealed class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public static readonly Guid TenantA = Guid.NewGuid();
    public static readonly Guid TenantB = Guid.NewGuid();
    public static readonly Guid AdminA = Guid.NewGuid();
    public static readonly Guid ViewerA = Guid.NewGuid();
    public static readonly Guid AnalystB = Guid.NewGuid();

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:17-alpine").Build();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Postgres", _postgres.GetConnectionString());
        builder.UseSetting("ConnectionStrings:Redis", "");
        builder.UseSetting("Auth:Issuer", "https://auth.test/");
        builder.UseSetting("Invitations:RegisterUrl", "https://auth.test/Account/Register");

        builder.ConfigureTestServices(services =>
        {
            services.AddAuthentication(TestAuthHandler.SchemeName)
                .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
            services.PostConfigure<AuthenticationOptions>(o =>
            {
                o.DefaultScheme = TestAuthHandler.SchemeName;
                o.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                o.DefaultChallengeScheme = TestAuthHandler.SchemeName;
                o.DefaultForbidScheme = TestAuthHandler.SchemeName;
            });
        });
    }

    public HttpClient ClientFor(Guid userId, Guid tenantId, string roles, string scopes = "api")
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.UserHeader, userId.ToString());
        client.DefaultRequestHeaders.Add(TestAuthHandler.TenantHeader, tenantId.ToString());
        client.DefaultRequestHeaders.Add(TestAuthHandler.RolesHeader, roles);
        client.DefaultRequestHeaders.Add(TestAuthHandler.ScopesHeader, scopes);
        client.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        return client;
    }

    public async Task InitializeAsync()
    {
        if (!Docker.IsAvailable)
            return;

        await _postgres.StartAsync();

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(_postgres.GetConnectionString())
            .UseSnakeCaseNamingConvention()
            .Options;
        await using var db = new AppDbContext(options, new SystemTenantContext());
        await db.Database.MigrateAsync();

        db.Tenants.AddRange(
            new Tenant(TenantA, "Tenant A", TenantPlan.Pro, DateTimeOffset.UtcNow),
            new Tenant(TenantB, "Tenant B", TenantPlan.Free, DateTimeOffset.UtcNow));
        AddUser(db, AdminA, TenantA, "admin@a.test", SystemRoles.AdminId);
        AddUser(db, ViewerA, TenantA, "viewer@a.test", SystemRoles.ViewerId);
        AddUser(db, AnalystB, TenantB, "analyst@b.test", SystemRoles.AnalystId);
        await db.SaveChangesAsync();
    }

    public new async Task DisposeAsync()
    {
        await base.DisposeAsync();
        await _postgres.DisposeAsync();
    }

    private static void AddUser(AppDbContext db, Guid id, Guid tenantId, string email, Guid roleId)
    {
        db.Users.Add(new User
        {
            Id = id,
            TenantId = tenantId,
            UserName = email,
            NormalizedUserName = email.ToUpperInvariant(),
            Email = email,
            NormalizedEmail = email.ToUpperInvariant(),
            EmailConfirmed = true,
            FullName = email.Split('@')[0],
            SecurityStamp = Guid.NewGuid().ToString(),
            CreatedAt = DateTimeOffset.UtcNow
        });
        db.UserRoles.Add(new IdentityUserRole<Guid> { UserId = id, RoleId = roleId });
    }
}
