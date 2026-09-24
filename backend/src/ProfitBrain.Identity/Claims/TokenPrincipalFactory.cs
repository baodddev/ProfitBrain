using System.Collections.Immutable;
using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
using OpenIddict.Abstractions;
using ProfitBrain.Domain.Users;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace ProfitBrain.Identity.Claims;

public static class ProfitBrainClaimTypes
{
    public const string TenantId = "tenant_id";

    // Claim nội bộ: không có destination nên chỉ nằm trong authorization code / refresh token (được mã hóa),
    // không bao giờ xuất hiện trong access token hay id token.
    public const string SecurityStamp = "pb_security_stamp";
    public const string SessionStart = "pb_session_start";
}

/// <summary>Dựng principal cho token: sub, tenant_id, role, amr... (mục 10.4).</summary>
public sealed class TokenPrincipalFactory(UserManager<User> userManager)
{
    /// <summary>Refresh token trượt 14 ngày nhưng phiên tối đa 30 ngày kể từ lần đăng nhập.</summary>
    public static readonly TimeSpan MaxSessionLifetime = TimeSpan.FromDays(30);

    public async Task<ClaimsPrincipal> CreateAsync(User user, ImmutableArray<string> scopes,
        IEnumerable<string> authenticationMethods, DateTimeOffset sessionStart)
    {
        var identity = new ClaimsIdentity(
            authenticationType: TokenValidationParameters.DefaultAuthenticationType,
            nameType: OpenIddictConstants.Claims.Name,
            roleType: OpenIddictConstants.Claims.Role);

        identity.SetClaim(OpenIddictConstants.Claims.Subject, user.Id.ToString())
            .SetClaim(OpenIddictConstants.Claims.Email, user.Email)
            .SetClaim(OpenIddictConstants.Claims.Name, user.FullName)
            .SetClaim(OpenIddictConstants.Claims.PreferredUsername, user.UserName)
            .SetClaim(ProfitBrainClaimTypes.TenantId, user.TenantId.ToString())
            .SetClaims(OpenIddictConstants.Claims.Role, [.. await userManager.GetRolesAsync(user)])
            .SetClaims(OpenIddictConstants.Claims.AuthenticationMethodReference, [.. authenticationMethods.Distinct()])
            .SetClaim(ProfitBrainClaimTypes.SecurityStamp, user.SecurityStamp)
            .SetClaim(ProfitBrainClaimTypes.SessionStart,
                sessionStart.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture));

        identity.SetScopes(scopes);
        identity.SetDestinations(GetDestinations);
        return new ClaimsPrincipal(identity);
    }

    public static DateTimeOffset? GetSessionStart(ClaimsPrincipal principal) =>
        long.TryParse(principal.GetClaim(ProfitBrainClaimTypes.SessionStart), NumberStyles.None,
            CultureInfo.InvariantCulture, out var seconds)
            ? DateTimeOffset.FromUnixTimeSeconds(seconds)
            : null;

    private static IEnumerable<string> GetDestinations(Claim claim)
    {
        var principal = claim.Subject!;
        switch (claim.Type)
        {
            case OpenIddictConstants.Claims.Subject:
            case ProfitBrainClaimTypes.TenantId:
            case OpenIddictConstants.Claims.Role:
            case OpenIddictConstants.Claims.AuthenticationMethodReference:
                yield return Destinations.AccessToken;
                yield return Destinations.IdentityToken;
                yield break;

            case OpenIddictConstants.Claims.Email:
                yield return Destinations.AccessToken;
                if (principal.HasScope(Scopes.Email))
                    yield return Destinations.IdentityToken;
                yield break;

            case OpenIddictConstants.Claims.Name:
            case OpenIddictConstants.Claims.PreferredUsername:
                if (principal.HasScope(Scopes.Profile))
                    yield return Destinations.IdentityToken;
                yield break;

            default:
                yield break;
        }
    }
}
