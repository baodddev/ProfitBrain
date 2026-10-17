using MediatR;
using ProfitBrain.Api.Authorization;
using ProfitBrain.Application.Reports;
using ProfitBrain.Domain.Authorization;

namespace ProfitBrain.Api.Endpoints;

internal sealed record CreateReportRequest(string? Type, DateOnly From, DateOnly To, string? Region, Guid[]? DatasetIds);

internal static class ReportEndpoints
{
    public static void MapReportEndpoints(this RouteGroupBuilder api)
    {
        var reports = api.MapGroup("/reports").WithTags("Reports");

        reports.MapPost("", async (CreateReportRequest body, ISender sender, CancellationToken ct) =>
            {
                var id = await sender.Send(
                    new CreateReportCommand(body.Type, body.From, body.To, body.Region, body.DatasetIds), ct);
                return TypedResults.Accepted($"/api/v1/reports/{id}", new { id });
            })
            .WithSummary("Tạo báo cáo AI (Worker gọi agent, sinh PDF/Excel) → 202")
            .RequirePermission(Permissions.ReportExport);

        reports.MapGet("", ([AsParameters] ListReportsQuery query, ISender sender, CancellationToken ct) =>
                sender.Send(query, ct))
            .WithSummary("Báo cáo của tổ chức, mới nhất trước")
            .RequirePermission(Permissions.ReportRead);

        reports.MapGet("/{id:guid}", (Guid id, ISender sender, CancellationToken ct) => sender.Send(new GetReportQuery(id), ct))
            .WithSummary("Trạng thái và kết quả (JSON của agent) khi đã xong")
            .RequirePermission(Permissions.ReportRead);

        reports.MapGet("/{id:guid}/download", async (Guid id, string? format, ISender sender, CancellationToken ct) =>
            {
                var file = await sender.Send(new GetReportFileQuery(id, format), ct);
                return Results.File(file.Content, file.ContentType, file.FileName);
            })
            .WithSummary("Tải file báo cáo: format=pdf|xlsx")
            .RequirePermission(Permissions.ReportExport);
    }
}
