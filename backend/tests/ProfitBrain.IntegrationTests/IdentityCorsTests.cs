using System.Net;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>SPA gọi /connect/token, /connect/revoke từ origin khác nên Authorization Server phải trả header CORS.</summary>
public class IdentityCorsTests(IdentityFactory factory) : IClassFixture<IdentityFactory>
{
    private static HttpRequestMessage Preflight(string origin)
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "connect/token");
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "content-type");
        return request;
    }

    [DockerFact]
    public async Task Token_endpoint_preflight_allows_spa_origin()
    {
        var response = await factory.CreateBrowser().SendAsync(Preflight("http://localhost:5173"));

        response.StatusCode.Should().Be(HttpStatusCode.NoContent);
        response.Headers.GetValues("Access-Control-Allow-Origin").Should().Equal("http://localhost:5173");
    }

    [DockerFact]
    public async Task Unknown_origin_gets_no_cors_header()
    {
        var response = await factory.CreateBrowser().SendAsync(Preflight("https://evil.test"));

        response.Headers.Contains("Access-Control-Allow-Origin").Should().BeFalse();
    }

    [DockerFact]
    public async Task Discovery_document_is_readable_cross_origin()
    {
        var request = new HttpRequestMessage(HttpMethod.Get, ".well-known/openid-configuration");
        request.Headers.Add("Origin", "http://localhost:5173");

        var response = await factory.CreateBrowser().SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Headers.GetValues("Access-Control-Allow-Origin").Should().Equal("http://localhost:5173");
    }
}
