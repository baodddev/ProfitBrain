using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Tenancy;

/// <summary>
/// Ngữ cảnh không lọc tenant — chỉ dùng cho Authorization Server (tìm user theo email khi đăng nhập),
/// job hệ thống và design-time. Không bao giờ đăng ký trong API.
/// </summary>
public sealed class SystemTenantContext : ITenantContext
{
    public Guid? TenantId => null;
    public bool IsFilterEnabled => false;
}
