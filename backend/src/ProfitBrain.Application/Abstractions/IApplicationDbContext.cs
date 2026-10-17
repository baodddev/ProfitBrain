using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Domain.Analysis;
using ProfitBrain.Domain.Analytics;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Domain.Audit;
using ProfitBrain.Domain.Notifications;
using ProfitBrain.Domain.Reports;
using ProfitBrain.Domain.Tenants;
using ProfitBrain.Domain.Users;

namespace ProfitBrain.Application.Abstractions;

public interface IApplicationDbContext
{
    DbSet<Tenant> Tenants { get; }
    DbSet<User> Users { get; }
    DbSet<Role> Roles { get; }
    DbSet<IdentityUserRole<Guid>> UserRoles { get; }
    DbSet<Permission> Permissions { get; }
    DbSet<RolePermission> RolePermissions { get; }
    DbSet<Invitation> Invitations { get; }
    DbSet<Dataset> Datasets { get; }
    DbSet<DatasetVersion> DatasetVersions { get; }
    DbSet<FactSale> FactSales { get; }
    DbSet<CurrentSale> CurrentSales { get; }
    DbSet<AnalysisSession> AnalysisSessions { get; }
    DbSet<AnalysisMessage> AnalysisMessages { get; }
    DbSet<Notification> Notifications { get; }
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<Report> Reports { get; }
    DbSet<KpiTarget> KpiTargets { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
