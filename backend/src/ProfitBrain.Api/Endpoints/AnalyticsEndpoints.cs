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

        group.MapGet("/metrics/timeseries", ([AsParameters] GetTimeseriesQuery query, ISender sender, CancellationToken ct) =>
                sender.Send(query, ct))
            .WithSummary("Doanh thu, lợi nhuận gộp, số đơn theo ngày/tháng (granularity=day|month)");

        group.MapGet("/metrics/breakdown", ([AsParameters] GetBreakdownQuery query, ISender sender, CancellationToken ct) =>
                sender.Send(query, ct))
            .WithSummary("Phân rã theo category/region/channel/customer_segment/product_name, giảm dần theo doanh thu");

        group.MapGet("/metrics/top", (Guid datasetId, DateOnly from, DateOnly to, string? region, string? dimension,
                    int? limit, ISender sender, CancellationToken ct) =>
                sender.Send(new GetBreakdownQuery(datasetId, from, to, region, dimension ?? "product_name", limit ?? 10), ct))
            .WithSummary("Top N theo doanh thu (mặc định 10 sản phẩm)");

        var targets = api.MapGroup("/kpi-targets").WithTags("KPI targets");

        targets.MapGet("", ([AsParameters] ListKpiTargetsQuery query, ISender sender, CancellationToken ct) =>
                sender.Send(query, ct))
            .WithSummary("Mục tiêu tháng của dataset (month = ngày đầu tháng)")
            .RequirePermission(Permissions.KpiRead);

        targets.MapPut("", (UpsertKpiTargetCommand body, ISender sender, CancellationToken ct) => sender.Send(body, ct))
            .WithSummary("Tạo hoặc sửa mục tiêu (revenue, gross_profit, orders, units)")
            .RequirePermission(Permissions.KpiManage);

        targets.MapDelete("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            {
                await sender.Send(new DeleteKpiTargetCommand(id), ct);
                return Results.NoContent();
            })
            .RequirePermission(Permissions.KpiManage);
    }
}
