using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Analysis;

/// <summary>Phiên chat với AI Agent trên các dataset cố định; thuộc về người tạo.</summary>
public class AnalysisSession : ITenantOwned
{
    private AnalysisSession() { }

    public AnalysisSession(Guid tenantId, Guid userId, string title, IReadOnlyList<Guid> datasetIds, DateTimeOffset now)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(title);
        Id = Guid.NewGuid();
        TenantId = tenantId;
        UserId = userId;
        Title = title.Trim();
        DatasetIds = [.. datasetIds];
        CreatedAt = now;
        LastActivityAt = now;
    }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid UserId { get; private set; }
    public string Title { get; private set; } = null!;
    public List<Guid> DatasetIds { get; private set; } = [];
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset LastActivityAt { get; private set; }
    public DateTimeOffset? DeletedAt { get; private set; }

    public void Touch(DateTimeOffset now) => LastActivityAt = now;

    public void Delete(DateTimeOffset now) => DeletedAt ??= now;
}
