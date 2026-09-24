using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using ProfitBrain.Application.Roles;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Infrastructure.Authorization;
using ProfitBrain.UnitTests.Support;

namespace ProfitBrain.UnitTests.Application;

public class PermissionServiceTests
{
    [Theory]
    [InlineData(SystemRoles.Viewer, Permissions.AnalysisUse, true)]
    [InlineData(SystemRoles.Viewer, Permissions.DatasetWrite, false)]
    [InlineData(SystemRoles.Analyst, Permissions.DatasetWrite, true)]
    [InlineData(SystemRoles.Analyst, Permissions.UserManage, false)]
    [InlineData(SystemRoles.Admin, Permissions.AuditRead, true)]
    public async Task System_roles_follow_permission_matrix(string role, string permission, bool expected)
    {
        await using var app = new TestApp();

        var granted = await app.WithDbAsync(db =>
            new PermissionService(db, NewCache()).HasAsync(TestApp.TenantA, [role], permission));

        granted.Should().Be(expected);
    }

    [Fact]
    public async Task Custom_role_only_applies_within_its_tenant()
    {
        await using var app = new TestApp();
        await app.SeedTenantsAsync();
        var admin = await app.AddUserAsync(TestApp.TenantA, "admin@a.test", SystemRoles.AdminId);
        app.ActAs(admin);
        await app.SendAsync(new CreateRoleCommand("Auditor", null, [Permissions.AuditRead]));

        var (inA, inB) = await app.WithDbAsync(async db =>
        {
            var service = new PermissionService(db, NewCache());
            return (await service.HasAsync(TestApp.TenantA, ["Auditor"], Permissions.AuditRead),
                    await service.HasAsync(TestApp.TenantB, ["Auditor"], Permissions.AuditRead));
        });

        inA.Should().BeTrue();
        inB.Should().BeFalse();
    }

    [Fact]
    public async Task Updating_role_invalidates_cached_permissions()
    {
        await using var app = new TestApp();
        await app.SeedTenantsAsync();
        var admin = await app.AddUserAsync(TestApp.TenantA, "admin@a.test", SystemRoles.AdminId);
        app.ActAs(admin);
        var role = await app.SendAsync(new CreateRoleCommand("Exporter", null, [Permissions.ReportRead]));

        // Nạp cache qua chính DI của app (cùng IDistributedCache mà handler dùng để invalidate).
        var before = await app.SendAsync(new ProfitBrain.Application.Me.GetMeQuery());
        app.ActAs(admin, "Exporter");
        (await app.SendAsync(new ProfitBrain.Application.Me.GetMeQuery())).Permissions
            .Should().BeEquivalentTo([Permissions.ReportRead]);

        app.ActAs(admin);
        await app.SendAsync(new UpdateRoleCommand(role.Id, "Exporter", null, [Permissions.ReportRead, Permissions.ReportExport]));

        app.ActAs(admin, "Exporter");
        (await app.SendAsync(new ProfitBrain.Application.Me.GetMeQuery())).Permissions
            .Should().BeEquivalentTo([Permissions.ReportRead, Permissions.ReportExport]);
        before.Permissions.Should().HaveCount(Permissions.All.Count);
    }

    private static MemoryDistributedCache NewCache() => new(Options.Create(new MemoryDistributedCacheOptions()));
}
