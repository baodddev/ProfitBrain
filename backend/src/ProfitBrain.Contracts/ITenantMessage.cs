namespace ProfitBrain.Contracts;

/// <summary>Mọi message xử lý dữ liệu của tenant phải mang TenantId để Worker áp filter + RLS đúng tenant.</summary>
public interface ITenantMessage
{
    Guid TenantId { get; }
}
