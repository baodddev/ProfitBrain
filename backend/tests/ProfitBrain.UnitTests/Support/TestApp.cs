using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using NSubstitute;
using ProfitBrain.Application;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Tenants;
using ProfitBrain.Domain.Users;
using ProfitBrain.Infrastructure.Authorization;
using ProfitBrain.Infrastructure.Identity;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.UnitTests.Support;

/// <summary>
/// Dựng pipeline Application thật (MediatR + validator + EF InMemory + Identity) với
/// user/tenant hiện tại điều khiển được — dùng để test use case và cách ly tenant.
/// </summary>
public sealed class TestApp : IAsyncDisposable
{
    public static readonly Guid TenantA = Guid.NewGuid();
    public static readonly Guid TenantB = Guid.NewGuid();

    private readonly ServiceProvider _root;
    private readonly string _dbName = Guid.NewGuid().ToString();

    public TestCurrentUser CurrentUser { get; } = new();
    public ISessionService Sessions { get; } = Substitute.For<ISessionService>();
    public IEmailSender Email { get; } = Substitute.For<IEmailSender>();
    public IBlobStorage Blob { get; } = Substitute.For<IBlobStorage>();
    public IEventPublisher Events { get; } = Substitute.For<IEventPublisher>();

    public TestApp()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddApplication();
        services.AddDbContext<AppDbContext>(o => o.UseInMemoryDatabase(_dbName));
        services.AddScoped<IApplicationDbContext>(sp => sp.GetRequiredService<AppDbContext>());
        services.AddIdentityCore<User>(IdentitySetup.ConfigureOptions)
            .AddRoles<Role>()
            .AddEntityFrameworkStores<AppDbContext>();
        services.AddDistributedMemoryCache();
        services.AddScoped<IPermissionService, PermissionService>();
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<ICurrentUser>(CurrentUser);
        services.AddSingleton<ITenantContext>(CurrentUser);
        services.AddSingleton(Sessions);
        services.AddSingleton(Email);
        services.AddSingleton(Blob);
        services.AddSingleton(Events);
        services.Configure<InvitationOptions>(o => o.RegisterUrl = "https://auth.test/Account/Register");
        _root = services.BuildServiceProvider(validateScopes: true);

        using var scope = _root.CreateScope();
        scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreated();
    }

    public async Task<TResponse> SendAsync<TResponse>(IRequest<TResponse> request)
    {
        await using var scope = _root.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ISender>().Send(request);
    }

    public async Task SendAsync(IRequest request)
    {
        await using var scope = _root.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ISender>().Send(request);
    }

    /// <summary>Truy cập DB không lọc tenant (để seed / kiểm tra).</summary>
    public async Task<T> WithDbAsync<T>(Func<AppDbContext, Task<T>> action)
    {
        var previous = CurrentUser.FilterEnabled;
        CurrentUser.FilterEnabled = false;
        try
        {
            await using var scope = _root.CreateAsyncScope();
            return await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
        }
        finally
        {
            CurrentUser.FilterEnabled = previous;
        }
    }

    public Task SeedTenantsAsync() => WithDbAsync(async db =>
    {
        db.Tenants.AddRange(
            new Tenant(TenantA, "Tenant A", TenantPlan.Pro, DateTimeOffset.UtcNow),
            new Tenant(TenantB, "Tenant B", TenantPlan.Free, DateTimeOffset.UtcNow));
        return await db.SaveChangesAsync();
    });

    public Task<User> AddUserAsync(Guid tenantId, string email, Guid roleId, UserStatus status = UserStatus.Active) =>
        WithDbAsync(async db =>
        {
            var user = new User
            {
                Id = Guid.NewGuid(),
                TenantId = tenantId,
                UserName = email,
                NormalizedUserName = email.ToUpperInvariant(),
                Email = email,
                NormalizedEmail = email.ToUpperInvariant(),
                EmailConfirmed = true,
                FullName = email.Split('@')[0],
                Status = status,
                SecurityStamp = Guid.NewGuid().ToString(),
                CreatedAt = DateTimeOffset.UtcNow
            };
            db.Users.Add(user);
            db.UserRoles.Add(new IdentityUserRole<Guid> { UserId = user.Id, RoleId = roleId });
            await db.SaveChangesAsync();
            return user;
        });

    public void ActAs(User user, params string[] roles)
    {
        CurrentUser.UserId = user.Id;
        CurrentUser.TenantId = user.TenantId;
        CurrentUser.Roles = roles.Length == 0 ? [SystemRoles.Admin] : roles;
    }

    public ValueTask DisposeAsync() => _root.DisposeAsync();
}

public sealed class TestCurrentUser : ICurrentUser, ITenantContext
{
    public bool IsAuthenticated => UserId != Guid.Empty;
    public Guid UserId { get; set; }
    public Guid TenantId { get; set; }
    public IReadOnlyList<string> Roles { get; set; } = [];
    public bool FilterEnabled { get; set; } = true;

    Guid? ITenantContext.TenantId => TenantId == Guid.Empty ? null : TenantId;
    bool ITenantContext.IsFilterEnabled => FilterEnabled;
}
