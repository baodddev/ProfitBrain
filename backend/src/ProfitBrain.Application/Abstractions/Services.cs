namespace ProfitBrain.Application.Abstractions;

/// <summary>Tra cứu permission theo role (có cache, TTL ngắn — mục 10.4).</summary>
public interface IPermissionService
{
    Task<IReadOnlySet<string>> GetPermissionsAsync(Guid tenantId, IEnumerable<string> roles,
        CancellationToken cancellationToken = default);

    Task<bool> HasAsync(Guid tenantId, IEnumerable<string> roles, string permission,
        CancellationToken cancellationToken = default);

    Task InvalidateRoleAsync(Guid tenantId, string roleName, CancellationToken cancellationToken = default);
}

public sealed record SessionDto(string Id, string? Client, DateTimeOffset? CreatedAt);

/// <summary>Phiên đăng nhập = authorization của OpenIddict (kèm refresh token).</summary>
public interface ISessionService
{
    Task<IReadOnlyList<SessionDto>> ListAsync(Guid userId, CancellationToken cancellationToken = default);

    /// <returns>false nếu phiên không tồn tại hoặc không thuộc về user.</returns>
    Task<bool> RevokeAsync(Guid userId, string sessionId, CancellationToken cancellationToken = default);

    Task RevokeAllAsync(Guid userId, CancellationToken cancellationToken = default);
}

public interface IEmailSender
{
    Task SendAsync(string to, string subject, string htmlBody, CancellationToken cancellationToken = default);
}

public sealed class InvitationOptions
{
    public const string SectionName = "Invitations";

    /// <summary>URL trang đăng ký trên Authorization Server, vd. https://auth.profitbrain.vn/Account/Register.</summary>
    public string RegisterUrl { get; set; } = string.Empty;

    public int LifetimeHours { get; set; } = 72;
}
