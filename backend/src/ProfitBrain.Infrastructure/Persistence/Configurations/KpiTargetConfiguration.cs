using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProfitBrain.Domain.Analytics;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Domain.Tenants;

namespace ProfitBrain.Infrastructure.Persistence.Configurations;

internal sealed class KpiTargetConfiguration : IEntityTypeConfiguration<KpiTarget>
{
    public void Configure(EntityTypeBuilder<KpiTarget> b)
    {
        b.ToTable("kpi_targets");
        b.Property(t => t.Id).ValueGeneratedNever();
        b.Property(t => t.KpiCode).HasMaxLength(50).IsRequired();
        b.Property(t => t.Target).HasPrecision(18, 2);
        b.HasIndex(t => new { t.TenantId, t.DatasetId, t.KpiCode, t.Month }).IsUnique();
        b.HasOne<Tenant>().WithMany().HasForeignKey(t => t.TenantId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne<Dataset>().WithMany().HasForeignKey(t => t.DatasetId).OnDelete(DeleteBehavior.Cascade);
    }
}
