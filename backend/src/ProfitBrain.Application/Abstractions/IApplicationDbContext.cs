using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Domain.Authorization;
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

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
