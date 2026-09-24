namespace ProfitBrain.Domain.Common;

/// <summary>Entity thuộc về một tenant; được lọc tự động bằng Global Query Filter.</summary>
public interface ITenantOwned
{
    Guid TenantId { get; }
}
