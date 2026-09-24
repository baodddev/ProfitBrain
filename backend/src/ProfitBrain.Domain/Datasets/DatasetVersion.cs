using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Datasets;

/// <summary>
/// Một lần upload file vào dataset. Vòng đời:
/// Pending → Analyzing → AwaitingMapping → Importing → Ready, hoặc Analyzing → Importing khi mapping đã lưu khớp header.
/// Bất kỳ bước nào lỗi → Failed.
/// </summary>
public class DatasetVersion : ITenantOwned
{
    private DatasetVersion() { }

    public DatasetVersion(Guid id, Guid tenantId, Guid datasetId, string filePath, string originalFileName, long fileSize,
        DatasetFileFormat format, Guid createdBy, DateTimeOffset now)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(filePath);
        ArgumentException.ThrowIfNullOrWhiteSpace(originalFileName);
        Id = id;
        TenantId = tenantId;
        DatasetId = datasetId;
        FilePath = filePath;
        OriginalFileName = originalFileName;
        FileSize = fileSize;
        Format = format;
        Status = DatasetVersionStatus.Pending;
        CreatedBy = createdBy;
        CreatedAt = now;
    }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid DatasetId { get; private set; }
    public string FilePath { get; private set; } = null!;
    public string OriginalFileName { get; private set; } = null!;
    public long FileSize { get; private set; }
    public DatasetFileFormat Format { get; private set; }
    public DatasetVersionStatus Status { get; private set; }
    public DetectedColumns? DetectedColumns { get; private set; }
    public DatasetSchema? Mapping { get; private set; }
    public int? RowCount { get; private set; }
    public ImportErrorReport? ErrorReport { get; private set; }
    public Guid CreatedBy { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? StartedAt { get; private set; }
    public DateTimeOffset? CompletedAt { get; private set; }
    public DateTimeOffset? PurgedAt { get; private set; }

    /// <summary>Chưa kết thúc (chưa Ready/Failed).</summary>
    public bool IsInProgress => Status is DatasetVersionStatus.Pending or DatasetVersionStatus.Analyzing
        or DatasetVersionStatus.AwaitingMapping or DatasetVersionStatus.Importing;

    /// <summary>Worker đang hoặc sắp xử lý file — không cho upload chồng hay xóa dataset.</summary>
    public bool IsBusy => Status is DatasetVersionStatus.Pending or DatasetVersionStatus.Analyzing
        or DatasetVersionStatus.Importing;

    public void StartAnalysis(DateTimeOffset now)
    {
        Ensure(DatasetVersionStatus.Pending);
        Status = DatasetVersionStatus.Analyzing;
        StartedAt = now;
    }

    /// <param name="autoMapping">Mapping đã lưu của dataset nếu khớp header → import luôn; null → chờ người dùng xác nhận.</param>
    public void CompleteAnalysis(DetectedColumns detected, DatasetSchema? autoMapping)
    {
        Ensure(DatasetVersionStatus.Analyzing);
        DetectedColumns = detected;
        if (autoMapping is null)
        {
            Status = DatasetVersionStatus.AwaitingMapping;
        }
        else
        {
            Mapping = autoMapping;
            Status = DatasetVersionStatus.Importing;
        }
    }

    public void ConfirmMapping(DatasetSchema mapping)
    {
        Ensure(DatasetVersionStatus.AwaitingMapping);
        Mapping = mapping;
        Status = DatasetVersionStatus.Importing;
    }

    public void MarkReady(int rowCount, DateTimeOffset now)
    {
        Ensure(DatasetVersionStatus.Importing);
        RowCount = rowCount;
        ErrorReport = null;
        Status = DatasetVersionStatus.Ready;
        CompletedAt = now;
    }

    public void MarkFailed(ImportErrorReport report, DateTimeOffset now)
    {
        if (!IsInProgress)
            throw new InvalidOperationException($"Version đã kết thúc ở trạng thái {Status}.");
        ErrorReport = report;
        Status = DatasetVersionStatus.Failed;
        CompletedAt = now;
    }

    /// <summary>Dữ liệu fact_sales của version đã bị xóa (version cũ hoặc dataset bị xóa).</summary>
    public void MarkPurged(DateTimeOffset now) => PurgedAt ??= now;

    private void Ensure(DatasetVersionStatus expected)
    {
        if (Status != expected)
            throw new InvalidOperationException($"Version đang ở trạng thái {Status}, cần {expected}.");
    }
}
