using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>Kiểm tra 3 lớp phân quyền và cách ly tenant trên API + PostgreSQL thật (mục 10.6, 14).</summary>
public class ApiSecurityTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);
    private HttpClient Viewer => factory.ClientFor(ApiFactory.ViewerA, ApiFactory.TenantA, SystemRoles.Viewer);

    [DockerFact]
    public async Task Anonymous_request_is_rejected()
    {
        var response = await factory.CreateClient().GetAsync("/api/v1/me");

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [DockerFact]
    public async Task Liveness_probe_is_public()
    {
        var response = await factory.CreateClient().GetAsync("/health/live");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [DockerFact]
    public async Task Token_without_api_scope_is_forbidden()
    {
        var client = factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin, scopes: "openid");

        var response = await client.GetAsync("/api/v1/me");

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [DockerFact]
    public async Task Me_returns_effective_permissions()
    {
        var me = await Viewer.GetFromJsonAsync<JsonElement>("/api/v1/me");

        me.GetProperty("email").GetString().Should().Be("viewer@a.test");
        me.GetProperty("tenant").GetProperty("name").GetString().Should().Be("Tenant A");
        me.GetProperty("permissions").EnumerateArray().Select(p => p.GetString())
            .Should().BeEquivalentTo(SystemRoles.PermissionMatrix[SystemRoles.Viewer]);
    }

    [DockerFact]
    public async Task Viewer_cannot_manage_users()
    {
        var response = await Viewer.GetAsync("/api/v1/users");

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [DockerFact]
    public async Task Admin_only_sees_users_of_own_tenant()
    {
        var page = await Admin.GetFromJsonAsync<JsonElement>("/api/v1/users?page=1&pageSize=50");

        page.GetProperty("items").EnumerateArray().Select(u => u.GetProperty("email").GetString())
            .Should().NotContain("analyst@b.test")
            .And.Contain(["admin@a.test", "viewer@a.test"]);
    }

    [DockerFact]
    public async Task Admin_cannot_touch_user_of_another_tenant()
    {
        var response = await Admin.PutAsJsonAsync($"/api/v1/users/{ApiFactory.AnalystB}/status", new { status = "Locked" });

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [DockerFact]
    public async Task Validation_errors_use_problem_details()
    {
        var response = await Admin.PostAsJsonAsync("/api/v1/users/invitations",
            new { email = "not-an-email", roleId = SystemRoles.ViewerId });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        problem.GetProperty("type").GetString().Should().Be("https://profitbrain/errors/validation");
        problem.GetProperty("errors").TryGetProperty("email", out _).Should().BeTrue();
        problem.TryGetProperty("traceId", out _).Should().BeTrue();
    }

    [DockerFact]
    public async Task Custom_role_lifecycle_is_scoped_to_tenant()
    {
        var created = await Admin.PostAsJsonAsync("/api/v1/roles",
            new { name = "Integration Auditor", permissions = new[] { Permissions.AuditRead } });
        created.StatusCode.Should().Be(HttpStatusCode.Created);

        var otherTenant = factory.ClientFor(ApiFactory.AnalystB, ApiFactory.TenantB, SystemRoles.Admin);
        var roles = await otherTenant.GetFromJsonAsync<JsonElement>("/api/v1/roles");

        roles.EnumerateArray().Select(r => r.GetProperty("name").GetString())
            .Should().NotContain("Integration Auditor");
    }
}
