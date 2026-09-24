namespace ProfitBrain.Application.Abstractions;

/// <summary>Người dùng của request hiện tại (lấy từ access token).</summary>
public interface ICurrentUser
{
    bool IsAuthenticated { get; }
    Guid UserId { get; }
    Guid TenantId { get; }
    IReadOnlyList<string> Roles { get; }
}

/// <summary>Tenant dùng cho Global Query Filter của DbContext.</summary>
public interface ITenantContext
{
    Guid? TenantId { get; }

    /// <summary>
    /// false chỉ dành cho Authorization Server / job hệ thống — nơi cần tìm user theo email
    /// trước khi biết tenant. API luôn bật.
    /// </summary>
    bool IsFilterEnabled { get; }
}
