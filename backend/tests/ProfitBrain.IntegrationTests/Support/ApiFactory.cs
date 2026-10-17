using System.Net.Http.Headers;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Tenants;
using ProfitBrain.Domain.Users;
using ProfitBrain.Infrastructure.Agent;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.Infrastructure.Tenancy;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;
using Testcontainers.PostgreSql;
using Testcontainers.RabbitMq;

namespace ProfitBrain.IntegrationTests.Support;

/// <summary>API thật + PostgreSQL thật (Testcontainers) + migration thật; chỉ thay phần xác thực.</summary>
public sealed class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public static readonly Guid TenantA = Guid.NewGuid();
    public static readonly Guid TenantB = Guid.NewGuid();
    public static readonly Guid AdminA = Guid.NewGuid();
    public static readonly Guid ViewerA = Guid.NewGuid();
    public static readonly Guid AnalystB = Guid.NewGuid();

    public const string AppRole = "profitbrain_app";
    public const string AppRolePassword = "app-role-password";

    /// <summary>AI Agent giả dùng chung cho mọi request của factory này.</summary>
    public FakeAgent Agent { get; } = new();

    /// <summary>Worker thật chạy cạnh API (consumer MassTransit).</summary>
    public WorkerHost? Worker { get; private set; }

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:17-alpine").Build();
    private readonly RabbitMqContainer _rabbit = new RabbitMqBuilder("rabbitmq:4-alpine").Build();
    private const string StorageAccessKey = "profitbrain-test";
    private const string StorageSecretKey = "profitbrain-test-secret";

    // Blob storage S3-compatible giống docker-compose (RustFS); ẩn danh bị 403 nghĩa là server đã sẵn sàng.
    private readonly IContainer _storage = new ContainerBuilder("rustfs/rustfs:latest")
        .WithPortBinding(9000, true)
        .WithEnvironment("RUSTFS_ACCESS_KEY", StorageAccessKey)
        .WithEnvironment("RUSTFS_SECRET_KEY", StorageSecretKey)
        .WithWaitStrategy(Wait.ForUnixContainer().UntilHttpRequestIsSucceeded(r => r
            .ForPort(9000)
            .ForStatusCode(System.Net.HttpStatusCode.Forbidden)))
        .Build();

    /// <summary>Role owner (superuser của container): chỉ dùng để migrate/seed và kiểm tra dữ liệu thô.</summary>
    public string AdminConnectionString => _postgres.GetConnectionString();

    /// <summary>Role ứng dụng (không phải superuser) — API dùng role này nên RLS có hiệu lực như production.</summary>
    public string AppConnectionString => new NpgsqlConnectionStringBuilder(AdminConnectionString)
    {
        Username = AppRole,
        Password = AppRolePassword
    }.ConnectionString;

    public const string AgentRole = "profitbrain_agent";
    public const string AgentRolePassword = "agent-role-password";

    /// <summary>Role chỉ đọc của AI Agent (spec agent-integration mục 4.1).</summary>
    public string AgentConnectionString => new NpgsqlConnectionStringBuilder(AdminConnectionString)
    {
        Username = AgentRole,
        Password = AgentRolePassword
    }.ConnectionString;

    /// <summary>Cấu hình dùng chung cho API và Worker host của test.</summary>
    public IReadOnlyDictionary<string, string?> Settings => new Dictionary<string, string?>
    {
        ["ConnectionStrings:Postgres"] = AppConnectionString,
        ["ConnectionStrings:Redis"] = "",
        ["RabbitMq:Host"] = _rabbit.Hostname,
        ["RabbitMq:Port"] = _rabbit.GetMappedPublicPort(5672).ToString(),
        ["RabbitMq:Username"] = "rabbitmq",
        ["RabbitMq:Password"] = "rabbitmq",
        ["Messaging:RetryIntervalsMs:0"] = "100",
        ["Messaging:RetryIntervalsMs:1"] = "100",
        ["Storage:ServiceUrl"] = $"http://{_storage.Hostname}:{_storage.GetMappedPublicPort(9000)}",
        ["Storage:AccessKey"] = StorageAccessKey,
        ["Storage:SecretKey"] = StorageSecretKey,
        ["Storage:Bucket"] = "profitbrain-test",
        ["Storage:EnsureBucket"] = "true",
        ["Agent:BaseUrl"] = "http://agent.test/",
        ["Agent:ApiKey"] = AgentContainer.ApiKey,
        // Các test khác gửi nhiều câu bằng một user/tenant: hạn mức đủ lớn để không chặn nhầm.
        ["Quota:DailyTokensPerTenant"] = "1000000000",
        ["RateLimiting:ChatPerMinute"] = "1000",
        ["Cors:AllowedOrigins:0"] = "http://localhost:5173"
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        foreach (var (key, value) in Settings)
            builder.UseSetting(key, value);
        builder.UseSetting("Auth:Issuer", "https://auth.test/");
        builder.UseSetting("Invitations:RegisterUrl", "https://auth.test/Account/Register");

        builder.ConfigureTestServices(services =>
        {
            services.AddHttpClient<IAiAgentClient, AiAgentClient>().ConfigurePrimaryHttpMessageHandler(() => Agent);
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

        await Task.WhenAll(_postgres.StartAsync(), _rabbit.StartAsync(), _storage.StartAsync());

        await DatabaseMigrator.MigrateAsync(AdminConnectionString, AppConnectionString, AgentConnectionString);

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(AdminConnectionString)
            .UseSnakeCaseNamingConvention()
            .Options;
        await using var db = new AppDbContext(options, new SystemTenantContext());

        db.Tenants.AddRange(
            new Tenant(TenantA, "Tenant A", TenantPlan.Pro, DateTimeOffset.UtcNow),
            new Tenant(TenantB, "Tenant B", TenantPlan.Free, DateTimeOffset.UtcNow));
        AddUser(db, AdminA, TenantA, "admin@a.test", SystemRoles.AdminId);
        AddUser(db, ViewerA, TenantA, "viewer@a.test", SystemRoles.ViewerId);
        AddUser(db, AnalystB, TenantB, "analyst@b.test", SystemRoles.AnalystId);
        await db.SaveChangesAsync();

        // Worker tạo bucket (EnsureBucket) trước khi API được khởi động lazy ở request đầu tiên.
        Worker = await WorkerHost.StartAsync(Settings, Agent);
    }

    public new async Task DisposeAsync()
    {
        await base.DisposeAsync();
        if (Worker is not null)
            await Worker.DisposeAsync();
        await _postgres.DisposeAsync();
        await _rabbit.DisposeAsync();
        await _storage.DisposeAsync();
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
