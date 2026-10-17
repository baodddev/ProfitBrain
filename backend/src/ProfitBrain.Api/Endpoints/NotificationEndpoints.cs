using MediatR;
using ProfitBrain.Application.Notifications;

namespace ProfitBrain.Api.Endpoints;

internal static class NotificationEndpoints
{
    /// <summary>Không cần permission: mỗi người chỉ thấy thông báo của chính mình.</summary>
    public static void MapNotificationEndpoints(this RouteGroupBuilder api)
    {
        var notifications = api.MapGroup("/notifications").WithTags("Notifications");

        notifications.MapGet("", (bool? unread, ISender sender, CancellationToken ct) =>
                sender.Send(new ListNotificationsQuery(unread ?? false), ct))
            .WithSummary("50 thông báo mới nhất của người dùng hiện tại, kèm số chưa đọc");

        notifications.MapPut("/{id:guid}/read", async (Guid id, ISender sender, CancellationToken ct) =>
        {
            await sender.Send(new MarkNotificationReadCommand(id), ct);
            return Results.NoContent();
        });

        notifications.MapPost("/read-all", async (ISender sender, CancellationToken ct) =>
        {
            await sender.Send(new MarkAllNotificationsReadCommand(), ct);
            return Results.NoContent();
        });
    }
}
