using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Audit;

public static class AuditActions
{
    /// <summary>AI Agent đã chạy truy vấn trên dữ liệu của tenant để trả lời một câu hỏi.</summary>
    public const string AnalysisQuery = "analysis.query";
}

/// <summary>Nhật ký thao tác; <see cref="Metadata"/> là jsonb tuỳ theo action.</summary>
public class AuditLog : ITenantOwned
{
    private AuditLog() { }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid? UserId { get; private set; }
    public string Action { get; private set; } = null!;
    public string? EntityType { get; private set; }
    public Guid? EntityId { get; private set; }
    public string Metadata { get; private set; } = null!;
    public DateTimeOffset CreatedAt { get; private set; }

    public static AuditLog Record(Guid tenantId, Guid? userId, string action, string? entityType, Guid? entityId,
        string metadataJson, DateTimeOffset now) => new()
    {
        Id = Guid.NewGuid(),
        TenantId = tenantId,
        UserId = userId,
        Action = action,
        EntityType = entityType,
        EntityId = entityId,
        Metadata = metadataJson,
        CreatedAt = now
    };
}
