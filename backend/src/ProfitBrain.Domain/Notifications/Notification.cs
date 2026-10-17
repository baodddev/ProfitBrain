using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Notifications;

public static class NotificationTypes
{
    public const string ReportCompleted = "report.completed";
    public const string ReportFailed = "report.failed";
    public const string KpiAlert = "kpi.alert";
}

/// <summary>Thông báo cho một người dùng; FE poll mỗi 30 giây.</summary>
public class Notification : ITenantOwned
{
    private Notification() { }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid UserId { get; private set; }
    public string Type { get; private set; } = null!;
    public string Title { get; private set; } = null!;
    public string Body { get; private set; } = null!;
    public string? Link { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? ReadAt { get; private set; }

    public static Notification Create(Guid tenantId, Guid userId, string type, string title, string body, string? link,
        DateTimeOffset now) => new()
    {
        Id = Guid.NewGuid(),
        TenantId = tenantId,
        UserId = userId,
        Type = type,
        Title = title,
        Body = body,
        Link = link,
        CreatedAt = now
    };

    public void MarkRead(DateTimeOffset now) => ReadAt ??= now;
}
