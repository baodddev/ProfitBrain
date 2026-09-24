using System.Security.Claims;
using Microsoft.AspNetCore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
using OpenIddict.Abstractions;
using OpenIddict.Server.AspNetCore;
using ProfitBrain.Domain.Users;
using ProfitBrain.Identity.Claims;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace ProfitBrain.Identity.Endpoints;

/// <summary>
/// Các endpoint OAuth 2.0 / OIDC chạy ở chế độ passthrough: OpenIddict đã validate request
/// (client, redirect_uri, PKCE, scope...), ở đây chỉ quyết định cấp token cho ai với claim gì.
/// </summary>
internal static class ConnectEndpoints
{
    private static readonly string[] GetPost = [HttpMethods.Get, HttpMethods.Post];

    public static void MapConnectEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapMethods("/connect/authorize", GetPost, AuthorizeAsync);
        app.MapPost("/connect/token", ExchangeAsync);
        app.MapMethods("/connect/userinfo", GetPost, UserInfoAsync);
        app.MapMethods("/connect/endsession", GetPost, EndSessionAsync);
    }

    private static async Task<IResult> AuthorizeAsync(
        HttpContext context,
        UserManager<User> userManager,
        SignInManager<User> signInManager,
        IOpenIddictScopeManager scopeManager,
        TokenPrincipalFactory principalFactory,
        TimeProvider clock)
    {
        var request = context.GetOpenIddictServerRequest()
            ?? throw new InvalidOperationException("Không đọc được yêu cầu OpenID Connect.");

        var cookie = await context.AuthenticateAsync(IdentityConstants.ApplicationScheme);
        var user = cookie.Succeeded ? await userManager.GetUserAsync(cookie.Principal) : null;

        if (user is null || !await IsActiveAsync(user, userManager, signInManager))
        {
            if (request.HasPromptValue(PromptValues.None))
                return Forbid(Errors.LoginRequired, "Người dùng chưa đăng nhập.");

            // Chuyển tới trang đăng nhập; sau khi đăng nhập quay lại đúng request authorize này.
            return Results.Challenge(
                new AuthenticationProperties { RedirectUri = context.Request.PathBase + context.Request.Path + QueryString.Create(
                    context.Request.HasFormContentType
                        ? context.Request.Form.ToList()
                        : context.Request.Query.ToList()) },
                [IdentityConstants.ApplicationScheme]);
        }

        // Client của ProfitBrain là first-party (consent_type = implicit) nên không cần màn hình đồng ý.
        var principal = await principalFactory.CreateAsync(
            user,
            request.GetScopes(),
            cookie.Principal!.FindAll(OpenIddictConstants.Claims.AuthenticationMethodReference).Select(c => c.Value),
            clock.GetUtcNow());

        principal.SetResources(await ToListAsync(scopeManager.ListResourcesAsync(principal.GetScopes())));

        return Results.SignIn(principal, authenticationScheme: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
    }

    private static async Task<IResult> ExchangeAsync(
        HttpContext context,
        UserManager<User> userManager,
        SignInManager<User> signInManager,
        IOpenIddictApplicationManager applicationManager,
        IOpenIddictScopeManager scopeManager,
        TokenPrincipalFactory principalFactory,
        TimeProvider clock)
    {
        var request = context.GetOpenIddictServerRequest()
            ?? throw new InvalidOperationException("Không đọc được yêu cầu OpenID Connect.");

        if (request.IsAuthorizationCodeGrantType() || request.IsRefreshTokenGrantType())
        {
            // Principal lấy từ authorization code / refresh token đã được OpenIddict xác thực.
            var stored = (await context.AuthenticateAsync(OpenIddictServerAspNetCoreDefaults.AuthenticationScheme)).Principal!;

            var user = await userManager.FindByIdAsync(stored.GetClaim(OpenIddictConstants.Claims.Subject)!);
            if (user is null || !await IsActiveAsync(user, userManager, signInManager))
                return Forbid(Errors.InvalidGrant, "Tài khoản không còn được phép đăng nhập.");

            // Đổi mật khẩu / bị khóa / đổi role → security stamp đổi → refresh token cũ vô hiệu (mục 10.7).
            if (stored.GetClaim(ProfitBrainClaimTypes.SecurityStamp) != user.SecurityStamp)
                return Forbid(Errors.InvalidGrant, "Phiên đăng nhập không còn hiệu lực.");

            var sessionStart = TokenPrincipalFactory.GetSessionStart(stored) ?? clock.GetUtcNow();
            if (clock.GetUtcNow() - sessionStart > TokenPrincipalFactory.MaxSessionLifetime)
                return Forbid(Errors.InvalidGrant, "Phiên đăng nhập đã quá thời hạn tối đa.");

            // Dựng lại claim từ DB để token mới phản ánh role hiện tại.
            var principal = await principalFactory.CreateAsync(
                user,
                stored.GetScopes(),
                stored.GetClaims(OpenIddictConstants.Claims.AuthenticationMethodReference),
                sessionStart);
            principal.SetResources(stored.GetResources());

            return Results.SignIn(principal, authenticationScheme: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
        }

        if (request.IsClientCredentialsGrantType())
        {
            var application = await applicationManager.FindByClientIdAsync(request.ClientId!)
                ?? throw new InvalidOperationException("Không tìm thấy client.");

            var identity = new ClaimsIdentity(TokenValidationParameters.DefaultAuthenticationType,
                OpenIddictConstants.Claims.Name, OpenIddictConstants.Claims.Role);
            identity.SetClaim(OpenIddictConstants.Claims.Subject, await applicationManager.GetClientIdAsync(application))
                .SetClaim(OpenIddictConstants.Claims.Name, await applicationManager.GetDisplayNameAsync(application));

            // OpenIddict đã kiểm tra client có permission với các scope được yêu cầu.
            identity.SetScopes(request.GetScopes());
            identity.SetResources(await ToListAsync(scopeManager.ListResourcesAsync(identity.GetScopes())));
            identity.SetDestinations(_ => [Destinations.AccessToken]);

            return Results.SignIn(new ClaimsPrincipal(identity),
                authenticationScheme: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
        }

        return Forbid(Errors.UnsupportedGrantType, "Grant type không được hỗ trợ.");
    }

    private static async Task<IResult> UserInfoAsync(HttpContext context, UserManager<User> userManager)
    {
        var principal = (await context.AuthenticateAsync(OpenIddictServerAspNetCoreDefaults.AuthenticationScheme)).Principal;
        var user = principal is null ? null : await userManager.FindByIdAsync(principal.GetClaim(OpenIddictConstants.Claims.Subject)!);

        if (principal is null || user is null)
        {
            return Results.Challenge(
                Properties(Errors.InvalidToken, "Access token không còn hợp lệ."),
                [OpenIddictServerAspNetCoreDefaults.AuthenticationScheme]);
        }

        var claims = new Dictionary<string, object>(StringComparer.Ordinal)
        {
            [OpenIddictConstants.Claims.Subject] = user.Id.ToString(),
            [ProfitBrainClaimTypes.TenantId] = user.TenantId.ToString(),
            [OpenIddictConstants.Claims.Role] = await userManager.GetRolesAsync(user)
        };

        if (principal.HasScope(Scopes.Profile))
        {
            claims[OpenIddictConstants.Claims.Name] = user.FullName;
            claims[OpenIddictConstants.Claims.PreferredUsername] = user.UserName!;
        }

        if (principal.HasScope(Scopes.Email))
        {
            claims[OpenIddictConstants.Claims.Email] = user.Email!;
            claims[OpenIddictConstants.Claims.EmailVerified] = user.EmailConfirmed;
        }

        return Results.Ok(claims);
    }

    private static async Task<IResult> EndSessionAsync(SignInManager<User> signInManager)
    {
        await signInManager.SignOutAsync();

        // OpenIddict tự chuyển về post_logout_redirect_uri đã đăng ký; RedirectUri chỉ dùng khi client không gửi.
        return Results.SignOut(new AuthenticationProperties { RedirectUri = "/" },
            [OpenIddictServerAspNetCoreDefaults.AuthenticationScheme]);
    }

    private static async Task<bool> IsActiveAsync(User user, UserManager<User> userManager,
        SignInManager<User> signInManager) =>
        user.Status == UserStatus.Active &&
        !await userManager.IsLockedOutAsync(user) &&
        await signInManager.CanSignInAsync(user);

    private static IResult Forbid(string error, string description) =>
        Results.Forbid(Properties(error, description), [OpenIddictServerAspNetCoreDefaults.AuthenticationScheme]);

    private static AuthenticationProperties Properties(string error, string description) =>
        new(new Dictionary<string, string?>
        {
            [OpenIddictServerAspNetCoreConstants.Properties.Error] = error,
            [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = description
        });

    private static async Task<List<T>> ToListAsync<T>(IAsyncEnumerable<T> source)
    {
        var list = new List<T>();
        await foreach (var item in source)
            list.Add(item);
        return list;
    }
}
