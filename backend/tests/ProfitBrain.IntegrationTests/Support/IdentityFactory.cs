using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Npgsql;
using ProfitBrain.Identity.Claims;
using Testcontainers.PostgreSql;

namespace ProfitBrain.IntegrationTests.Support;

/// <summary>
/// Authorization Server thật trên PostgreSQL thật. Chạy ở môi trường Development để StartupSeeder
/// migrate DB, đăng ký client và tạo admin mẫu.
/// </summary>
public sealed class IdentityFactory : WebApplicationFactory<TokenPrincipalFactory>, IAsyncLifetime
{
    public const string RedirectUri = "https://app.test/callback";
    public const string AdminEmail = "admin@e2e.test";
    public const string AdminPassword = "e2e-admin-password-2026";

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:17-alpine").Build();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        // Seeder migrate bằng role owner rồi tạo role app; Authorization Server chạy bằng role app.
        var admin = _postgres.GetConnectionString();
        builder.UseSetting("ConnectionStrings:PostgresAdmin", admin);
        builder.UseSetting("ConnectionStrings:Postgres", new NpgsqlConnectionStringBuilder(admin)
        {
            Username = ApiFactory.AppRole,
            Password = ApiFactory.AppRolePassword
        }.ConnectionString);
        builder.UseSetting("ConnectionStrings:Redis", "");
        builder.UseSetting("Identity:Issuer", "https://localhost/");
        builder.UseSetting("Clients:Spa:RedirectUris:0", RedirectUri);
        builder.UseSetting("Clients:Spa:PostLogoutRedirectUris:0", "https://app.test/");
        builder.UseSetting("Seed:Enabled", "true");
        builder.UseSetting("Seed:AdminEmail", AdminEmail);
        builder.UseSetting("Seed:AdminPassword", AdminPassword);
    }

    public HttpClient CreateBrowser() => CreateClient(new WebApplicationFactoryClientOptions
    {
        AllowAutoRedirect = false,
        HandleCookies = true,
        BaseAddress = new Uri("https://localhost/")
    });

    public async Task InitializeAsync()
    {
        if (Docker.IsAvailable)
            await _postgres.StartAsync();
    }

    public new async Task DisposeAsync()
    {
        await base.DisposeAsync();
        await _postgres.DisposeAsync();
    }
}
