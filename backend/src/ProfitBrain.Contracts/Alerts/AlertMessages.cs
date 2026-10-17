namespace ProfitBrain.Contracts.Alerts;

/// <summary>Trigger mỗi giờ cho từng tenant: so KPI tháng của <paramref name="Today"/> với mục tiêu.</summary>
public sealed record AlertEvaluationRequested(Guid TenantId, DateOnly Today) : ITenantMessage;
