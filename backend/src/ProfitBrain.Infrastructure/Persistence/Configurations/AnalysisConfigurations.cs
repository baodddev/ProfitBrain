using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProfitBrain.Domain.Analysis;
using ProfitBrain.Domain.Tenants;

namespace ProfitBrain.Infrastructure.Persistence.Configurations;

internal sealed class AnalysisSessionConfiguration : IEntityTypeConfiguration<AnalysisSession>
{
    public void Configure(EntityTypeBuilder<AnalysisSession> b)
    {
        b.ToTable("analysis_sessions");
        b.Property(s => s.Id).ValueGeneratedNever();
        b.Property(s => s.Title).HasMaxLength(200).IsRequired();
        b.Property(s => s.DatasetIds).HasColumnType("uuid[]");
        b.HasIndex(s => new { s.TenantId, s.UserId, s.LastActivityAt });
        b.HasOne<Tenant>().WithMany().HasForeignKey(s => s.TenantId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class AnalysisMessageConfiguration : IEntityTypeConfiguration<AnalysisMessage>
{
    public void Configure(EntityTypeBuilder<AnalysisMessage> b)
    {
        b.ToTable("analysis_messages");
        b.Property(m => m.Id).ValueGeneratedNever();
        b.Property(m => m.Role).HasMaxLength(20).IsRequired();
        b.Property(m => m.Content).IsRequired();
        b.Property(m => m.Artifacts).HasColumnType("jsonb");
        b.Property(m => m.Status).HasConversion<short>();
        b.Property(m => m.ErrorCode).HasMaxLength(50);
        b.HasIndex(m => new { m.SessionId, m.CreatedAt });
        // Mỗi phiên chỉ một câu trả lời đang stream — chặn gửi trùng khi hai request đua nhau.
        b.HasIndex(m => m.SessionId).IsUnique().HasFilter("status = 0")
            .HasDatabaseName("ux_analysis_messages_session_streaming");
        b.HasOne<AnalysisSession>().WithMany().HasForeignKey(m => m.SessionId).OnDelete(DeleteBehavior.Cascade);
    }
}
