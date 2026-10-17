using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using OpenIddict.Abstractions;
using ProfitBrain.Domain.Users;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>Luồng Authorization Code + PKCE end-to-end trên Authorization Server (mục 10.3, 10.4, 14).</summary>
public partial class OAuthFlowTests(IdentityFactory factory) : IClassFixture<IdentityFactory>
{
    private const string Scopes = "openid profile email offline_access api";

    [DockerFact]
    public async Task Discovery_document_advertises_only_s256_pkce()
    {
        var discovery = await ReadJsonAsync(await factory.CreateBrowser().GetAsync(".well-known/openid-configuration"));

        discovery.GetProperty("issuer").GetString().Should().Be("https://localhost/");
        discovery.GetProperty("code_challenge_methods_supported").EnumerateArray().Select(e => e.GetString())
            .Should().Equal("S256");
        discovery.GetProperty("grant_types_supported").EnumerateArray().Select(e => e.GetString())
            .Should().NotContain(["password", "implicit"]);
    }

    [DockerFact]
    public async Task Authorization_code_with_pkce_issues_tokens_with_tenant_and_roles()
    {
        var browser = factory.CreateBrowser();
        var tokens = await LoginAsync(browser);

        var access = DecodeJwtPayload(tokens.GetProperty("access_token").GetString()!);
        access.GetProperty("aud").ToString().Should().Contain("profitbrain-api");
        access.GetProperty("client_id").GetString().Should().Be("profitbrain-spa");
        access.GetProperty("tenant_id").GetString().Should().NotBeNullOrEmpty();
        access.GetProperty("role").ToString().Should().Contain("Admin");
        access.GetProperty("scope").GetString().Should().Contain("api");
        access.GetProperty("amr").ToString().Should().Contain("pwd");
        access.TryGetProperty("pb_security_stamp", out _).Should().BeFalse("claim nội bộ không được lọt vào access token");

        tokens.GetProperty("expires_in").GetInt32().Should().BeLessThanOrEqualTo(15 * 60);
        tokens.TryGetProperty("refresh_token", out _).Should().BeTrue();
        tokens.TryGetProperty("id_token", out _).Should().BeTrue();
    }

    [DockerFact]
    public async Task Refresh_token_rotates_and_reuse_is_rejected()
    {
        var browser = factory.CreateBrowser();
        var first = (await LoginAsync(browser)).GetProperty("refresh_token").GetString()!;

        var rotated = await RefreshAsync(browser, first);
        rotated.StatusCode.Should().Be(HttpStatusCode.OK);
        var second = (await ReadJsonAsync(rotated)).GetProperty("refresh_token").GetString()!;
        second.Should().NotBe(first);

        var reused = await RefreshAsync(browser, first);
        reused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ReadJsonAsync(reused)).GetProperty("error").GetString().Should().Be("invalid_grant");

        // Phát hiện dùng lại → cả chuỗi bị thu hồi, token mới nhất cũng không dùng được nữa.
        var afterReuse = await RefreshAsync(browser, second);
        afterReuse.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ReadJsonAsync(afterReuse)).GetProperty("error").GetString().Should().Be("invalid_grant");
    }

    [DockerFact]
    public async Task Changing_security_stamp_invalidates_refresh_token()
    {
        var browser = factory.CreateBrowser();
        var refreshToken = (await LoginAsync(browser)).GetProperty("refresh_token").GetString()!;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
            await users.UpdateSecurityStampAsync((await users.FindByEmailAsync(IdentityFactory.AdminEmail))!);
        }

        var response = await RefreshAsync(browser, refreshToken);
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ReadJsonAsync(response)).GetProperty("error").GetString().Should().Be("invalid_grant");
    }

    [DockerFact]
    public async Task Plain_code_challenge_is_rejected()
    {
        var response = await factory.CreateBrowser().GetAsync(AuthorizeUrl("verifier-verifier-verifier-verifier-verifier", "plain"));

        var location = response.Headers.Location?.ToString() ?? string.Empty;
        var body = await response.Content.ReadAsStringAsync();
        (location + body).Should().Contain("invalid_request");
    }

    [DockerFact]
    public async Task Wrong_password_does_not_sign_in()
    {
        var browser = factory.CreateBrowser();
        var loginPage = await browser.GetStringAsync("Account/Login");

        var response = await browser.PostAsync("Account/Login", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["Input.Email"] = IdentityFactory.AdminEmail,
            ["Input.Password"] = "definitely-wrong",
            ["__RequestVerificationToken"] = AntiforgeryToken(loginPage)
        }));

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        // Razor mã hóa ký tự tiếng Việt thành entity HTML, nên decode trước khi so sánh.
        WebUtility.HtmlDecode(await response.Content.ReadAsStringAsync()).Should().Contain("Email hoặc mật khẩu không đúng");
    }

    private async Task<JsonElement> LoginAsync(HttpClient browser)
    {
        var verifier = Base64Url(RandomNumberGenerator.GetBytes(32));
        var challenge = Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));

        // 1. Authorize khi chưa đăng nhập → chuyển tới trang Login.
        var authorize = await browser.GetAsync(AuthorizeUrl(challenge, "S256"));
        authorize.StatusCode.Should().Be(HttpStatusCode.Redirect);
        var loginUrl = authorize.Headers.Location!;
        loginUrl.ToString().Should().Contain("/Account/Login");

        // 2. Đăng nhập bằng mật khẩu.
        var loginPage = await browser.GetStringAsync(loginUrl);
        var returnUrl = QueryHelpers.ParseQuery(loginUrl.Query)["ReturnUrl"].ToString();
        var login = await browser.PostAsync(loginUrl, new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["Input.Email"] = IdentityFactory.AdminEmail,
            ["Input.Password"] = IdentityFactory.AdminPassword,
            ["ReturnUrl"] = returnUrl,
            ["__RequestVerificationToken"] = AntiforgeryToken(loginPage)
        }));
        login.StatusCode.Should().Be(HttpStatusCode.Redirect, await login.Content.ReadAsStringAsync());

        // 3. Quay lại authorize → redirect về SPA kèm code.
        var callback = await browser.GetAsync(login.Headers.Location);
        callback.StatusCode.Should().Be(HttpStatusCode.Redirect);
        callback.Headers.Location!.ToString().Should().StartWith(IdentityFactory.RedirectUri);
        var query = QueryHelpers.ParseQuery(callback.Headers.Location.Query);
        query["state"].ToString().Should().Be("state-123");

        // 4. Đổi code + code_verifier lấy token.
        var token = await browser.PostAsync("connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["client_id"] = "profitbrain-spa",
            ["code"] = query["code"].ToString(),
            ["redirect_uri"] = IdentityFactory.RedirectUri,
            ["code_verifier"] = verifier
        }));
        token.StatusCode.Should().Be(HttpStatusCode.OK, await token.Content.ReadAsStringAsync());
        return await ReadJsonAsync(token);
    }

    private static Task<HttpResponseMessage> RefreshAsync(HttpClient browser, string refreshToken) =>
        browser.PostAsync("connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["client_id"] = "profitbrain-spa",
            ["refresh_token"] = refreshToken
        }));

    private static string AuthorizeUrl(string challenge, string method) =>
        QueryHelpers.AddQueryString("connect/authorize", new Dictionary<string, string?>
        {
            ["response_type"] = "code",
            ["client_id"] = "profitbrain-spa",
            ["redirect_uri"] = IdentityFactory.RedirectUri,
            ["scope"] = Scopes,
            ["state"] = "state-123",
            ["nonce"] = "nonce-123",
            ["code_challenge"] = challenge,
            ["code_challenge_method"] = method
        });

    private static string AntiforgeryToken(string html) =>
        AntiforgeryRegex().Match(html).Groups[1].Value;

    /// <summary>D2 (spec agent-integration): agent không còn client OAuth; bản ghi cũ trong DB dev phải bị gỡ.</summary>
    [DockerFact]
    public async Task Legacy_ai_agent_client_and_scope_are_removed()
    {
        using (var scope = factory.Services.CreateScope())
        {
            var apps = scope.ServiceProvider.GetRequiredService<IOpenIddictApplicationManager>();
            var scopes = scope.ServiceProvider.GetRequiredService<IOpenIddictScopeManager>();
            if (await apps.FindByClientIdAsync("profitbrain-ai-agent") is null)
                await apps.CreateAsync(new OpenIddictApplicationDescriptor
                {
                    ClientId = "profitbrain-ai-agent",
                    ClientSecret = "legacy-secret",
                    ClientType = OpenIddictConstants.ClientTypes.Confidential
                });
            if (await scopes.FindByNameAsync("internal.data") is null)
                await scopes.CreateAsync(new OpenIddictScopeDescriptor { Name = "internal.data" });
        }

        var seeder = factory.Services.GetServices<IHostedService>().Single(s => s.GetType().Name == "StartupSeeder");
        await seeder.StartAsync(CancellationToken.None);

        using (var scope = factory.Services.CreateScope())
        {
            (await scope.ServiceProvider.GetRequiredService<IOpenIddictApplicationManager>()
                .FindByClientIdAsync("profitbrain-ai-agent")).Should().BeNull();
            (await scope.ServiceProvider.GetRequiredService<IOpenIddictScopeManager>()
                .FindByNameAsync("internal.data")).Should().BeNull();
        }
        var discovery = await ReadJsonAsync(await factory.CreateBrowser().GetAsync(".well-known/openid-configuration"));
        discovery.GetProperty("scopes_supported").EnumerateArray().Select(e => e.GetString())
            .Should().NotContain("internal.data");
    }

    private static async Task<JsonElement> ReadJsonAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();

    private static JsonElement DecodeJwtPayload(string jwt)
    {
        var payload = jwt.Split('.')[1].Replace('-', '+').Replace('_', '/');
        payload = payload.PadRight(payload.Length + (4 - payload.Length % 4) % 4, '=');
        return JsonDocument.Parse(Convert.FromBase64String(payload)).RootElement.Clone();
    }

    private static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    [GeneratedRegex("name=\"__RequestVerificationToken\" type=\"hidden\" value=\"([^\"]+)\"")]
    private static partial Regex AntiforgeryRegex();
}
