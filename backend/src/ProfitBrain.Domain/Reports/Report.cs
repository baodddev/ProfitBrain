using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Reports;

public enum ReportStatus
{
    Pending = 0,
    Completed = 1,
    Failed = 2
}

/// <summary>Báo cáo AI cho một dataset và một kỳ; Worker gọi agent rồi sinh PDF/Excel.</summary>
public class Report : ITenantOwned
{
    public const string AiSummary = "ai_summary";

    private Report() { }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid DatasetId { get; private set; }
    public Guid CreatedBy { get; private set; }
    public string Type { get; private set; } = null!;
    public DateOnly From { get; private set; }
    public DateOnly To { get; private set; }
    public string? Region { get; private set; }
    public ReportStatus Status { get; private set; }

    /// <summary>JSON nguyên bản agent trả (jsonb).</summary>
    public string? Result { get; private set; }

    public string? PdfKey { get; private set; }
    public string? XlsxKey { get; private set; }
    public string? Error { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? CompletedAt { get; private set; }

    public static Report Request(Guid tenantId, Guid datasetId, Guid createdBy, DateOnly from, DateOnly to, string? region,
        DateTimeOffset now) => new()
    {
        Id = Guid.NewGuid(),
        TenantId = tenantId,
        DatasetId = datasetId,
        CreatedBy = createdBy,
        Type = AiSummary,
        From = from,
        To = to,
        Region = region,
        Status = ReportStatus.Pending,
        CreatedAt = now
    };

    public void Complete(string resultJson, string pdfKey, string xlsxKey, DateTimeOffset now)
    {
        EnsurePending();
        Result = resultJson;
        PdfKey = pdfKey;
        XlsxKey = xlsxKey;
        Status = ReportStatus.Completed;
        CompletedAt = now;
    }

    public void Fail(string error, DateTimeOffset now)
    {
        EnsurePending();
        Error = error;
        Status = ReportStatus.Failed;
        CompletedAt = now;
    }

    private void EnsurePending()
    {
        if (Status != ReportStatus.Pending)
            throw new InvalidOperationException($"Báo cáo {Id} đã ở trạng thái {Status}.");
    }
}
