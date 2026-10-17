using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Analysis;
using ProfitBrain.Infrastructure.Quota;
using StackExchange.Redis;
using ProfitBrain.Infrastructure.Authorization;
using ProfitBrain.Infrastructure.Configuration;
using ProfitBrain.Infrastructure.Email;
using ProfitBrain.Infrastructure.Identity;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure;

public static class DependencyInjection
{
    /// <summary>
    /// Đăng ký persistence, cache, OpenIddict core và các service hạ tầng.
    /// Host phải tự đăng ký <see cref="ITenantContext"/> phù hợp.
    /// </summary>
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        GlobalizationGuard.EnsureCulturesAvailable();

        var postgres = configuration.GetConnectionString("Postgres")
            ?? throw new InvalidOperationException("Thiếu ConnectionStrings:Postgres.");
        var redis = configuration.GetConnectionString("Redis");

        services.AddScoped<TenantConnectionInterceptor>();
        services.AddDbContext<AppDbContext>((sp, options) =>
        {
            ConfigureDbContext(options, postgres);
            options.AddInterceptors(sp.GetRequiredService<TenantConnectionInterceptor>());
        });
        services.AddScoped<IApplicationDbContext>(sp => sp.GetRequiredService<AppDbContext>());

        services.Configure<QuotaOptions>(configuration.GetSection(QuotaOptions.SectionName));
        if (string.IsNullOrWhiteSpace(redis))
        {
            services.AddDistributedMemoryCache();
            services.AddSingleton<ITokenQuota, InMemoryTokenQuota>();
        }
        else
        {
            // abortConnect=false: Redis chưa lên lúc khởi động thì vẫn chạy, quota fail-open và tự nối lại.
            services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(redis + ",abortConnect=false"));
            services.AddSingleton<ITokenQuota, RedisTokenQuota>();
            services.AddStackExchangeRedisCache(o =>
            {
                o.Configuration = redis;
                o.InstanceName = "profitbrain:";
            });
        }

        services.AddSingleton(TimeProvider.System);
        services.AddScoped<IPermissionService, PermissionService>();
        services.AddScoped<ISessionService, SessionService>();
        services.AddSingleton<IEmailSender, LoggingEmailSender>();
        services.Configure<InvitationOptions>(configuration.GetSection(InvitationOptions.SectionName));

        services.AddOpenIddict()
            .AddCore(o => o.UseEntityFrameworkCore()
                .UseDbContext<AppDbContext>()
                .ReplaceDefaultEntities<Guid>());

        var health = services.AddHealthChecks()
            .AddNpgSql(postgres, name: "postgres", tags: ["ready"]);
        if (!string.IsNullOrWhiteSpace(redis))
            health.AddRedis(redis, name: "redis", tags: ["ready"]);

        return services;
    }

    public static void ConfigureDbContext(DbContextOptionsBuilder options, string connectionString) =>
        options
            .UseNpgsql(connectionString, npgsql => npgsql.MigrationsHistoryTable("__ef_migrations_history"))
            .UseSnakeCaseNamingConvention();

    /// <summary>Identity store (UserManager) cho host không cần cookie/SignInManager, vd. API.</summary>
    public static IServiceCollection AddIdentityStores(this IServiceCollection services)
    {
        services.AddIdentityCore<Domain.Users.User>(IdentitySetup.ConfigureOptions)
            .AddRoles<Domain.Users.Role>()
            .AddEntityFrameworkStores<AppDbContext>();
        return services;
    }
}
