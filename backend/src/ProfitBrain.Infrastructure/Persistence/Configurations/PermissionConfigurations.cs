using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Users;

namespace ProfitBrain.Infrastructure.Persistence.Configurations;

internal sealed class PermissionConfiguration : IEntityTypeConfiguration<Permission>
{
    public void Configure(EntityTypeBuilder<Permission> b)
    {
        b.ToTable("permissions");
        b.Property(p => p.Id).ValueGeneratedNever();
        b.Property(p => p.Code).HasMaxLength(100).IsRequired();
        b.Property(p => p.Description).HasMaxLength(300).IsRequired();
        b.HasIndex(p => p.Code).IsUnique();
        b.HasData(Permissions.All);
    }
}

internal sealed class RolePermissionConfiguration : IEntityTypeConfiguration<RolePermission>
{
    public void Configure(EntityTypeBuilder<RolePermission> b)
    {
        b.ToTable("role_permissions");
        b.HasKey(rp => new { rp.RoleId, rp.PermissionId });
        b.HasOne<Role>().WithMany().HasForeignKey(rp => rp.RoleId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne<Permission>().WithMany().HasForeignKey(rp => rp.PermissionId).OnDelete(DeleteBehavior.Cascade);

        var roleIds = new Dictionary<string, Guid>
        {
            [SystemRoles.Admin] = SystemRoles.AdminId,
            [SystemRoles.Analyst] = SystemRoles.AnalystId,
            [SystemRoles.Viewer] = SystemRoles.ViewerId
        };
        b.HasData(SystemRoles.PermissionMatrix.SelectMany(entry => entry.Value.Select(code =>
            new RolePermission(roleIds[entry.Key], Permissions.All.Single(p => p.Code == code).Id))));
    }
}
