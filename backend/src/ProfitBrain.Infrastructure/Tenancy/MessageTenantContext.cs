using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Tenancy;

/// <summary>Tenant của message đang xử lý trong Worker (scoped theo message). Filter luôn bật.</summary>
public sealed class MessageTenantContext : ITenantContext
{
    public Guid? TenantId { get; private set; }

    public bool IsFilterEnabled => true;

    public void Set(Guid tenantId)
    {
        if (TenantId is { } current && current != tenantId)
            throw new InvalidOperationException("Không được đổi tenant trong cùng một scope xử lý message.");
        TenantId = tenantId;
    }
}
