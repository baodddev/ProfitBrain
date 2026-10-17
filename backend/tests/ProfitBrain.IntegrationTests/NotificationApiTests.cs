using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Notifications;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class NotificationApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);
    private HttpClient Viewer => factory.ClientFor(ApiFactory.ViewerA, ApiFactory.TenantA, SystemRoles.Viewer);
    private HttpClient OtherTenant => factory.ClientFor(ApiFactory.AnalystB, ApiFactory.TenantB, SystemRoles.Analyst);

    /// <summary>Các test cùng lớp dùng chung user nên chỉ so theo id đã seed, không so tổng số.</summary>
    private async Task<Notification> SeedAsync(Guid userId, string title, DateTimeOffset createdAt, bool read = false)
    {
        var notification = Notification.Create(ApiFactory.TenantA, userId, NotificationTypes.ReportCompleted, title,
            "Nội dung", "/reports/x", createdAt);
        if (read)
            notification.MarkRead(createdAt);
        await using var db = AnalysisApi.AdminDb(factory);
        db.Notifications.Add(notification);
        await db.SaveChangesAsync();
        return notification;
    }

    private static async Task<JsonElement> ListAsync(HttpClient client, bool unread)
    {
        var response = await client.GetAsync($"/api/v1/notifications?unread={unread.ToString().ToLowerInvariant()}");
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static IEnumerable<Guid> Ids(JsonElement list) =>
        list.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("id").GetGuid());

    [DockerFact]
    public async Task Lists_only_own_unread_newest_first()
    {
        var now = DateTimeOffset.UtcNow;
        var older = await SeedAsync(ApiFactory.ViewerA, "Cũ", now.AddMinutes(-5));
        var read = await SeedAsync(ApiFactory.ViewerA, "Đã đọc", now.AddMinutes(-1), read: true);
        var adminOnly = await SeedAsync(ApiFactory.AdminA, "Của admin", now);

        var unread = await ListAsync(Viewer, unread: true);
        Ids(unread).Should().Contain(older.Id).And.NotContain(read.Id).And.NotContain(adminOnly.Id);
        unread.GetProperty("unreadCount").GetInt32().Should().Be(Ids(unread).Count());

        var all = Ids(await ListAsync(Viewer, unread: false)).ToList();
        all.Should().ContainInOrder(read.Id, older.Id).And.NotContain(adminOnly.Id);
        var item = (await ListAsync(Viewer, unread: false)).GetProperty("items").EnumerateArray()
            .Single(i => i.GetProperty("id").GetGuid() == older.Id);
        item.GetProperty("type").GetString().Should().Be("report.completed");
        item.GetProperty("link").GetString().Should().Be("/reports/x");
    }

    [DockerFact]
    public async Task Mark_read_and_read_all()
    {
        var mine = await SeedAsync(ApiFactory.AdminA, "Một", DateTimeOffset.UtcNow);
        await SeedAsync(ApiFactory.AdminA, "Hai", DateTimeOffset.UtcNow);
        var others = await SeedAsync(ApiFactory.ViewerA, "Của viewer", DateTimeOffset.UtcNow);
        var before = (await ListAsync(Admin, unread: true)).GetProperty("unreadCount").GetInt32();

        (await Admin.PutAsync($"/api/v1/notifications/{mine.Id}/read", null)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        var after = await ListAsync(Admin, unread: true);
        after.GetProperty("unreadCount").GetInt32().Should().Be(before - 1);
        Ids(after).Should().NotContain(mine.Id);

        (await Admin.PutAsync($"/api/v1/notifications/{others.Id}/read", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Admin.PostAsync("/api/v1/notifications/read-all", null)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await ListAsync(Admin, unread: true)).GetProperty("unreadCount").GetInt32().Should().Be(0);
        Ids(await ListAsync(Viewer, unread: true)).Should().Contain(others.Id, "read-all chỉ áp dụng cho user hiện tại");
    }

    [DockerFact]
    public async Task Other_tenant_sees_nothing()
    {
        var seeded = await SeedAsync(ApiFactory.AnalystB, "Lạc tenant", DateTimeOffset.UtcNow); // tenant A, user id của B
        var list = await ListAsync(OtherTenant, unread: false);
        Ids(list).Should().NotContain(seeded.Id);
        (await OtherTenant.PutAsync($"/api/v1/notifications/{seeded.Id}/read", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
