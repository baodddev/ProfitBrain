using MediatR;
using Microsoft.AspNetCore.Mvc;
using ProfitBrain.Api.Authorization;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Api.Endpoints;

internal sealed record CreateDatasetRequest(string Name, string? Description);

internal static class DatasetEndpoints
{
    public static void MapDatasetEndpoints(this RouteGroupBuilder api)
    {
        var datasets = api.MapGroup("/datasets").WithTags("Datasets");

        datasets.MapGet("/", ([AsParameters] ListDatasetsQuery query, ISender sender, CancellationToken ct) =>
                sender.Send(query, ct))
            .RequirePermission(Permissions.DatasetRead);

        datasets.MapGet("/fields", (ISender sender, CancellationToken ct) => sender.Send(new ListDatasetFieldsQuery(), ct))
            .WithSummary("Trường chuẩn để dựng màn hình mapping")
            .RequirePermission(Permissions.DatasetRead);

        datasets.MapPost("/", async (CreateDatasetRequest body, ISender sender, CancellationToken ct) =>
            {
                var dataset = await sender.Send(new CreateDatasetCommand(body.Name, body.Description), ct);
                return TypedResults.Created($"/api/v1/datasets/{dataset.Id}", dataset);
            })
            .RequirePermission(Permissions.DatasetWrite);

        datasets.MapGet("/{id:guid}", (Guid id, ISender sender, CancellationToken ct) => sender.Send(new GetDatasetQuery(id), ct))
            .RequirePermission(Permissions.DatasetRead);

        datasets.MapDelete("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            {
                await sender.Send(new DeleteDatasetCommand(id), ct);
                return Results.NoContent();
            })
            .WithSummary("Xóa mềm; dữ liệu và file được dọn nền")
            .RequirePermission(Permissions.DatasetWrite);

        datasets.MapPut("/{id:guid}/schema", async (Guid id, DatasetSchema body, ISender sender, CancellationToken ct) =>
            {
                await sender.Send(new UpdateDatasetSchemaCommand(id, body), ct);
                return Results.NoContent();
            })
            .WithSummary("Sửa mapping dùng cho các lần upload sau")
            .RequirePermission(Permissions.DatasetWrite);

        datasets.MapPost("/{id:guid}/uploads", async (Guid id, IFormFile file, ISender sender, CancellationToken ct) =>
            {
                await using var stream = file.OpenReadStream();
                var accepted = await sender.Send(new UploadDatasetFileCommand(id, file.FileName, file.Length, stream), ct);
                return TypedResults.Accepted($"/api/v1/datasets/{id}/versions/{accepted.VersionId}", accepted);
            })
            .WithSummary("Upload file .csv/.xlsx (≤ 50MB); xử lý nền, theo dõi qua GET version")
            .RequirePermission(Permissions.DatasetWrite)
            .DisableAntiforgery() // API dùng Bearer token, không dùng cookie → không cần antiforgery
            // Kestrel mặc định chặn body > 30MB; nâng riêng cho route này. Form limit lớn hơn để handler trả 413 rõ ràng.
            .WithMetadata(new RequestSizeLimitAttribute(DatasetLimits.MaxFileBytes + 1024 * 1024))
            .WithFormOptions(multipartBodyLengthLimit: DatasetLimits.MaxFileBytes + 10 * 1024 * 1024);

        datasets.MapGet("/{id:guid}/versions", (Guid id, int? page, int? pageSize, ISender sender, CancellationToken ct) =>
                sender.Send(new ListDatasetVersionsQuery(id, page ?? 1, pageSize ?? 20), ct))
            .RequirePermission(Permissions.DatasetRead);

        datasets.MapGet("/{id:guid}/versions/{versionId:guid}",
                (Guid id, Guid versionId, ISender sender, CancellationToken ct) =>
                    sender.Send(new GetDatasetVersionQuery(id, versionId), ct))
            .WithSummary("Trạng thái xử lý, lỗi validate, cột phát hiện và mapping gợi ý")
            .RequirePermission(Permissions.DatasetRead);

        datasets.MapPost("/{id:guid}/versions/{versionId:guid}/mapping",
                async (Guid id, Guid versionId, DatasetSchema body, ISender sender, CancellationToken ct) =>
                {
                    await sender.Send(new ConfirmMappingCommand(id, versionId, body), ct);
                    return TypedResults.Accepted($"/api/v1/datasets/{id}/versions/{versionId}");
                })
            .WithSummary("Xác nhận mapping cho version đang chờ → import nền")
            .RequirePermission(Permissions.DatasetWrite);

        datasets.MapGet("/{id:guid}/preview", (Guid id, int? limit, ISender sender, CancellationToken ct) =>
                sender.Send(new GetDatasetPreviewQuery(id, limit ?? 100), ct))
            .WithSummary("Tối đa 100 dòng đã chuẩn hóa của version hiện hành")
            .RequirePermission(Permissions.DatasetRead);
    }
}
