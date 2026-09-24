using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Tenants;
using ProfitBrain.Domain.Users;

namespace ProfitBrain.Infrastructure.Persistence.Configurations;

internal sealed class TenantConfiguration : IEntityTypeConfiguration<Tenant>
{
    public void Configure(EntityTypeBuilder<Tenant> b)
    {
        b.ToTable("tenants");
        b.Property(t => t.Id).ValueGeneratedNever();
        b.Property(t => t.Name).HasMaxLength(200).IsRequired();
        b.Property(t => t.Plan).HasConversion<string>().HasMaxLength(50);
    }
}

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> b)
    {
        b.ToTable("asp_net_users");
        b.Property(u => u.FullName).HasMaxLength(200).IsRequired();
        b.Property(u => u.Status).HasConversion<short>();
        b.HasIndex(u => u.TenantId);
        b.HasOne<Tenant>().WithMany().HasForeignKey(u => u.TenantId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class RoleConfiguration : IEntityTypeConfiguration<Role>
{
    private const string SeedStamp = "8c1e2f4a-5b6d-4e7f-8091-a2b3c4d5e6f7";

    public void Configure(EntityTypeBuilder<Role> b)
    {
        b.ToTable("asp_net_roles");
        b.Property(r => r.Description).HasMaxLength(300);
        b.HasOne<Tenant>().WithMany().HasForeignKey(r => r.TenantId).OnDelete(DeleteBehavior.Cascade);

        // Identity mặc định bắt tên role duy nhất toàn cục; ở đây tên chỉ cần duy nhất trong phạm vi tenant.
        var globalIndex = b.Metadata.GetIndexes()
            .FirstOrDefault(i => i.Properties is [{ Name: nameof(Role.NormalizedName) }]);
        if (globalIndex is not null)
            b.Metadata.RemoveIndex(globalIndex);
        b.HasIndex(r => new { r.TenantId, r.NormalizedName }).IsUnique().AreNullsDistinct(false);

        b.HasData(
            SystemRole(SystemRoles.AdminId, SystemRoles.Admin, "Toàn quyền trong tổ chức"),
            SystemRole(SystemRoles.AnalystId, SystemRoles.Analyst, "Phân tích, quản lý dữ liệu và KPI"),
            SystemRole(SystemRoles.ViewerId, SystemRoles.Viewer, "Chỉ xem"));
    }

    private static Role SystemRole(Guid id, string name, string description) => new()
    {
        Id = id,
        Name = name,
        NormalizedName = name.ToUpperInvariant(),
        Description = description,
        ConcurrencyStamp = SeedStamp
    };
}

internal sealed class InvitationConfiguration : IEntityTypeConfiguration<Invitation>
{
    public void Configure(EntityTypeBuilder<Invitation> b)
    {
        b.ToTable("invitations");
        b.Property(i => i.Id).ValueGeneratedNever();
        b.Property(i => i.Email).HasMaxLength(256).IsRequired();
        b.Property(i => i.NormalizedEmail).HasMaxLength(256).IsRequired();
        b.Property(i => i.TokenHash).HasMaxLength(100).IsRequired();
        b.HasIndex(i => i.TokenHash).IsUnique();
        b.HasIndex(i => new { i.TenantId, i.NormalizedEmail });
        b.HasOne<Tenant>().WithMany().HasForeignKey(i => i.TenantId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne<Role>().WithMany().HasForeignKey(i => i.RoleId).OnDelete(DeleteBehavior.Cascade);
    }
}
