namespace ProfitBrain.Contracts.Datasets;

/// <summary>File đã lên blob, version ở trạng thái Pending → Worker phân tích header.</summary>
public sealed record DatasetUploaded(Guid TenantId, Guid DatasetId, Guid VersionId) : ITenantMessage;

/// <summary>Mapping đã chốt, version ở trạng thái Importing → Worker import.</summary>
public sealed record DatasetImportRequested(Guid TenantId, Guid DatasetId, Guid VersionId) : ITenantMessage;

/// <summary>Version mới đã thành version hiện hành (Sprint 3: tính lại KPI, xóa cache).</summary>
public sealed record DatasetVersionReady(Guid TenantId, Guid DatasetId, Guid VersionId) : ITenantMessage;

/// <summary>Dataset bị xóa mềm → Worker xóa fact_sales và blob.</summary>
public sealed record DatasetDeleted(Guid TenantId, Guid DatasetId) : ITenantMessage;
