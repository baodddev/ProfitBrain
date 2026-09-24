using OpenIddict.Abstractions;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Identity;

/// <summary>
/// Mỗi lần đăng nhập, OpenIddict tạo một authorization ad-hoc gắn với chuỗi refresh token;
/// thu hồi authorization = đăng xuất phiên đó trên mọi thiết bị dùng chung refresh token.
/// </summary>
internal sealed class SessionService(
    IOpenIddictAuthorizationManager authorizations,
    IOpenIddictApplicationManager applications,
    IOpenIddictTokenManager tokens) : ISessionService
{
    public async Task<IReadOnlyList<SessionDto>> ListAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var sessions = new List<SessionDto>();
        await foreach (var authorization in authorizations.FindBySubjectAsync(userId.ToString(), cancellationToken))
        {
            if (!await authorizations.HasStatusAsync(authorization, OpenIddictConstants.Statuses.Valid, cancellationToken))
                continue;

            string? client = null;
            var applicationId = await authorizations.GetApplicationIdAsync(authorization, cancellationToken);
            if (applicationId is not null && await applications.FindByIdAsync(applicationId, cancellationToken) is { } app)
                client = await applications.GetDisplayNameAsync(app, cancellationToken);

            sessions.Add(new SessionDto(
                (await authorizations.GetIdAsync(authorization, cancellationToken))!,
                client,
                await authorizations.GetCreationDateAsync(authorization, cancellationToken)));
        }

        return sessions.OrderByDescending(s => s.CreatedAt).ToList();
    }

    public async Task<bool> RevokeAsync(Guid userId, string sessionId, CancellationToken cancellationToken = default)
    {
        if (!Guid.TryParse(sessionId, out _))
            return false;

        var authorization = await authorizations.FindByIdAsync(sessionId, cancellationToken);
        if (authorization is null ||
            await authorizations.GetSubjectAsync(authorization, cancellationToken) != userId.ToString())
            return false;

        await authorizations.TryRevokeAsync(authorization, cancellationToken);
        await tokens.RevokeByAuthorizationIdAsync(sessionId, cancellationToken);
        return true;
    }

    public async Task RevokeAllAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var subject = userId.ToString();
        await authorizations.RevokeBySubjectAsync(subject, cancellationToken);
        await tokens.RevokeBySubjectAsync(subject, cancellationToken);
    }
}
