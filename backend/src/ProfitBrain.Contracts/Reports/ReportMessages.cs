namespace ProfitBrain.Contracts.Reports;

/// <summary>Báo cáo vừa được yêu cầu (Pending) → Worker gọi agent POST /report và sinh file.</summary>
public sealed record ReportRequested(Guid TenantId, Guid ReportId) : ITenantMessage;
