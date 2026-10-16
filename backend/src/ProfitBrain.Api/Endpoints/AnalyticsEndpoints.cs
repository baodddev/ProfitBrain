using MediatR;
using ProfitBrain.Api.Authorization;
using ProfitBrain.Application.Analytics;
using ProfitBrain.Domain.Authorization;

namespace ProfitBrain.Api.Endpoints;

internal static class AnalyticsEndpoints
{
    public static void MapAnalyticsEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/").WithTags("Analytics").RequirePermission(Permissions.KpiRead);

        group.MapGet("/kpis/summary", ([AsParameters] GetKpiSummaryQuery query, ISender sender, CancellationToken ct) =>
                sender.Send(query, ct))
            .WithSummary("7 KPI cố định của dataset (đọc current_sales) kèm kỳ trước cùng độ dài");
    }
}
