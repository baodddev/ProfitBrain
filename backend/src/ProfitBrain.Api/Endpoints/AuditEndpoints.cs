using MediatR;
using ProfitBrain.Api.Authorization;
using ProfitBrain.Application.Audit;
using ProfitBrain.Domain.Authorization;

namespace ProfitBrain.Api.Endpoints;

internal static class AuditEndpoints
{
    public static void MapAuditEndpoints(this RouteGroupBuilder api) =>
        api.MapGet("/audit-logs", ([AsParameters] ListAuditLogsQuery query, ISender sender, CancellationToken ct) =>
                sender.Send(query, ct))
            .WithTags("Audit")
            .WithSummary("Nhật ký thao tác của tổ chức, mới nhất trước; lọc theo action (vd. analysis.query)")
            .RequirePermission(Permissions.AuditRead);
}
