using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Domain.Reports;
using ProfitBrain.Domain.Tenants;

namespace ProfitBrain.Infrastructure.Persistence.Configurations;

internal sealed class ReportConfiguration : IEntityTypeConfiguration<Report>
{
    public void Configure(EntityTypeBuilder<Report> b)
    {
        b.ToTable("reports");
        b.Property(r => r.Id).ValueGeneratedNever();
        b.Property(r => r.Type).HasMaxLength(50).IsRequired();
        b.Property(r => r.From).HasColumnName("from_date");
        b.Property(r => r.To).HasColumnName("to_date");
        b.Property(r => r.Region).HasMaxLength(500);
        b.Property(r => r.Status).HasConversion<short>();
        b.Property(r => r.Result).HasColumnType("jsonb");
        b.Property(r => r.PdfKey).HasMaxLength(500);
        b.Property(r => r.XlsxKey).HasMaxLength(500);
        b.Property(r => r.Error).HasMaxLength(500);
        b.HasIndex(r => new { r.TenantId, r.CreatedAt });
        // Consumer báo cáo chạy ngoài inbox: hai lần giao trùng chạy song song thì lần ghi sau bị từ chối, không ghi đè.
        b.Property<uint>("xmin").IsRowVersion();
        b.HasOne<Tenant>().WithMany().HasForeignKey(r => r.TenantId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne<Dataset>().WithMany().HasForeignKey(r => r.DatasetId).OnDelete(DeleteBehavior.Cascade);
    }
}
