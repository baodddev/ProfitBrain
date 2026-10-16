using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Domain.Tenants;

namespace ProfitBrain.Infrastructure.Persistence.Configurations;

internal sealed class DatasetConfiguration : IEntityTypeConfiguration<Dataset>
{
    public void Configure(EntityTypeBuilder<Dataset> b)
    {
        b.ToTable("datasets");
        b.Property(d => d.Id).ValueGeneratedNever();
        b.Property(d => d.Name).HasMaxLength(200).IsRequired();
        b.Property(d => d.Description).HasMaxLength(1000);
        b.Property(d => d.SourceType).HasMaxLength(30).IsRequired();
        b.Property(d => d.Schema).IsJson().HasColumnName("schema_json");
        // Tên duy nhất trong tenant, không tính dataset đã xóa mềm.
        b.HasIndex(d => new { d.TenantId, d.Name }).IsUnique().HasFilter("deleted_at IS NULL");
        b.HasOne<Tenant>().WithMany().HasForeignKey(d => d.TenantId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class DatasetVersionConfiguration : IEntityTypeConfiguration<DatasetVersion>
{
    public void Configure(EntityTypeBuilder<DatasetVersion> b)
    {
        b.ToTable("dataset_versions");
        b.Property(v => v.Id).ValueGeneratedNever();
        b.Property(v => v.FilePath).IsRequired();
        b.Property(v => v.OriginalFileName).HasMaxLength(255).IsRequired();
        b.Property(v => v.Format).HasConversion<string>().HasMaxLength(10);
        b.Property(v => v.Status).HasConversion<short>();
        b.Property(v => v.DetectedColumns).IsJson();
        b.Property(v => v.Mapping).IsJson().HasColumnName("mapping_json");
        b.Property(v => v.ErrorReport).IsJson();
        b.HasIndex(v => new { v.TenantId, v.DatasetId, v.CreatedAt });
        // Mỗi dataset chỉ có một version Worker đang/sắp xử lý (Pending, Analyzing, Importing) — chặn upload đồng thời.
        b.HasIndex(v => v.DatasetId).IsUnique().HasFilter("status IN (0, 1, 3)")
            .HasDatabaseName("ux_dataset_versions_dataset_id_busy");
        // xmin làm concurrency token: API (xác nhận mapping, thay version chờ) và Worker không ghi đè trạng thái của nhau.
        b.Property<uint>("xmin").IsRowVersion();
        b.HasOne<Dataset>().WithMany().HasForeignKey(v => v.DatasetId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class FactSaleConfiguration : IEntityTypeConfiguration<FactSale>
{
    public void Configure(EntityTypeBuilder<FactSale> b)
    {
        b.ToTable("fact_sales");
        b.HasKey(f => f.Id);
        b.Property(f => f.Id).UseIdentityByDefaultColumn();
        foreach (var text in new[] { nameof(FactSale.ProductCode), nameof(FactSale.ProductName), nameof(FactSale.Category),
                     nameof(FactSale.Region), nameof(FactSale.Channel), nameof(FactSale.CustomerSegment) })
            b.Property(text).HasMaxLength(500);
        b.Property(f => f.Quantity).HasPrecision(18, 4);
        b.Property(f => f.Revenue).HasPrecision(18, 2);
        b.Property(f => f.Cost).HasPrecision(18, 2);
        b.Property(f => f.Discount).HasPrecision(18, 2);
        b.Property(f => f.Extra).HasColumnType("jsonb");
        // Mọi truy vấn KPI lọc theo version hiện hành → dataset_version_id đứng ngay sau tenant_id.
        b.HasIndex(f => new { f.TenantId, f.DatasetVersionId, f.TxnDate });
        b.HasIndex(f => new { f.TenantId, f.DatasetVersionId, f.ProductCode });
        b.HasIndex(f => new { f.TenantId, f.DatasetVersionId, f.Region });
        b.HasOne<DatasetVersion>().WithMany().HasForeignKey(f => f.DatasetVersionId).OnDelete(DeleteBehavior.Cascade);
    }
}

/// <summary>View chỉ đọc do migration AddCurrentSalesView tạo; EF không quản lý cấu trúc của nó.</summary>
internal sealed class CurrentSaleConfiguration : IEntityTypeConfiguration<CurrentSale>
{
    public void Configure(EntityTypeBuilder<CurrentSale> b)
    {
        b.HasNoKey();
        b.ToView("current_sales");
        b.Property(c => c.Quantity).HasPrecision(18, 4);
        b.Property(c => c.Revenue).HasPrecision(18, 2);
        b.Property(c => c.Cost).HasPrecision(18, 2);
        b.Property(c => c.Discount).HasPrecision(18, 2);
    }
}
