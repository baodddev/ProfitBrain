using MassTransit;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using OpenIddict.EntityFrameworkCore.Models;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Domain.Analysis;
using ProfitBrain.Domain.Analytics;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Domain.Audit;
using ProfitBrain.Domain.Notifications;
using ProfitBrain.Domain.Reports;
using ProfitBrain.Domain.Tenants;
using ProfitBrain.Domain.Users;

namespace ProfitBrain.Infrastructure.Persistence;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options, ITenantContext tenantContext)
    : IdentityDbContext<User, Role, Guid>(options), IApplicationDbContext
{
    public DbSet<Tenant> Tenants => Set<Tenant>();
    public DbSet<Permission> Permissions => Set<Permission>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<Invitation> Invitations => Set<Invitation>();
    public DbSet<Dataset> Datasets => Set<Dataset>();
    public DbSet<DatasetVersion> DatasetVersions => Set<DatasetVersion>();
    public DbSet<FactSale> FactSales => Set<FactSale>();
    public DbSet<CurrentSale> CurrentSales => Set<CurrentSale>();
    public DbSet<AnalysisSession> AnalysisSessions => Set<AnalysisSession>();
    public DbSet<AnalysisMessage> AnalysisMessages => Set<AnalysisMessage>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<Report> Reports => Set<Report>();
    public DbSet<KpiTarget> KpiTargets => Set<KpiTarget>();

    // EF Core tham số hóa các thành viên của DbContext trong query filter theo từng instance.
    private bool TenantFilterEnabled => tenantContext.IsFilterEnabled;
    private Guid? CurrentTenantId => tenantContext.TenantId;

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.UseOpenIddict<Guid>();
        builder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        // Bảng inbox/outbox của MassTransit (EF Outbox: lưu DB và publish message nhất quán).
        builder.AddInboxStateEntity();
        builder.AddOutboxMessageEntity();
        builder.AddOutboxStateEntity();

        builder.Entity<User>().HasQueryFilter(u => !TenantFilterEnabled || u.TenantId == CurrentTenantId);
        builder.Entity<Invitation>().HasQueryFilter(i => !TenantFilterEnabled || i.TenantId == CurrentTenantId);
        builder.Entity<Role>().HasQueryFilter(r =>
            !TenantFilterEnabled || r.TenantId == null || r.TenantId == CurrentTenantId);
        builder.Entity<Dataset>().HasQueryFilter(d =>
            d.DeletedAt == null && (!TenantFilterEnabled || d.TenantId == CurrentTenantId));
        builder.Entity<DatasetVersion>().HasQueryFilter(v => !TenantFilterEnabled || v.TenantId == CurrentTenantId);
        builder.Entity<FactSale>().HasQueryFilter(f => !TenantFilterEnabled || f.TenantId == CurrentTenantId);
        builder.Entity<AuditLog>().HasQueryFilter(a => !TenantFilterEnabled || a.TenantId == CurrentTenantId);
        builder.Entity<CurrentSale>().HasQueryFilter(c => !TenantFilterEnabled || c.TenantId == CurrentTenantId);
        builder.Entity<AnalysisSession>().HasQueryFilter(s =>
            s.DeletedAt == null && (!TenantFilterEnabled || s.TenantId == CurrentTenantId));
        builder.Entity<AnalysisMessage>().HasQueryFilter(m => !TenantFilterEnabled || m.TenantId == CurrentTenantId);
        builder.Entity<Notification>().HasQueryFilter(n => !TenantFilterEnabled || n.TenantId == CurrentTenantId);
        builder.Entity<Report>().HasQueryFilter(r => !TenantFilterEnabled || r.TenantId == CurrentTenantId);
        builder.Entity<KpiTarget>().HasQueryFilter(t => !TenantFilterEnabled || t.TenantId == CurrentTenantId);

        // Identity/OpenIddict tự đặt tên bảng tường minh nên naming convention không đổi được — đặt lại theo snake_case.
        builder.Entity<IdentityUserRole<Guid>>().ToTable("asp_net_user_roles");
        builder.Entity<IdentityUserClaim<Guid>>().ToTable("asp_net_user_claims");
        builder.Entity<IdentityUserLogin<Guid>>().ToTable("asp_net_user_logins");
        builder.Entity<IdentityUserToken<Guid>>().ToTable("asp_net_user_tokens");
        builder.Entity<IdentityRoleClaim<Guid>>().ToTable("asp_net_role_claims");

        builder.Entity<OpenIddictEntityFrameworkCoreApplication<Guid>>().ToTable("openiddict_applications");
        builder.Entity<OpenIddictEntityFrameworkCoreAuthorization<Guid>>().ToTable("openiddict_authorizations");
        builder.Entity<OpenIddictEntityFrameworkCoreScope<Guid>>().ToTable("openiddict_scopes");
        builder.Entity<OpenIddictEntityFrameworkCoreToken<Guid>>().ToTable("openiddict_tokens");
    }
}
