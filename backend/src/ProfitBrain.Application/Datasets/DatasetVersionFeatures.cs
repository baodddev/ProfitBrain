using FluentValidation;
using FluentValidation.Results;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Common.Models;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets;

public sealed record UploadAcceptedDto(Guid VersionId);

public sealed record DatasetVersionSummaryDto(
    Guid Id,
    DatasetVersionStatus Status,
    string OriginalFileName,
    long FileSize,
    DatasetFileFormat Format,
    int? RowCount,
    bool IsCurrent,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt);

public sealed record DatasetVersionDto(
    Guid Id,
    Guid DatasetId,
    DatasetVersionStatus Status,
    string OriginalFileName,
    long FileSize,
    DatasetFileFormat Format,
    int? RowCount,
    bool IsCurrent,
    ImportErrorReport? ErrorReport,
    DetectedColumns? DetectedColumns,
    DatasetSchema? Mapping,
    DateTimeOffset CreatedAt,
    DateTimeOffset? StartedAt,
    DateTimeOffset? CompletedAt);

/// <param name="Content">Stream seek được (ASP.NET đệm file upload ra đĩa).</param>
public sealed record UploadDatasetFileCommand(Guid DatasetId, string FileName, long Length, Stream Content)
    : IRequest<UploadAcceptedDto>;

internal sealed class UploadDatasetFileValidator : AbstractValidator<UploadDatasetFileCommand>
{
    public UploadDatasetFileValidator()
    {
        RuleFor(x => x.FileName).NotEmpty().MaximumLength(255).OverridePropertyName("file");
        RuleFor(x => x.Length).GreaterThan(0).WithMessage("File rỗng").OverridePropertyName("file");
    }
}

internal sealed class UploadDatasetFileHandler(
    IApplicationDbContext db,
    ICurrentUser currentUser,
    IBlobStorage blobs,
    IEventPublisher events,
    TimeProvider clock) : IRequestHandler<UploadDatasetFileCommand, UploadAcceptedDto>
{
    public const string SupersededMessage = "Bị thay thế bởi lần upload mới.";

    public async Task<UploadAcceptedDto> Handle(UploadDatasetFileCommand request, CancellationToken cancellationToken)
    {
        if (request.Length > DatasetLimits.MaxFileBytes)
            throw new PayloadTooLargeException($"File vượt quá {DatasetLimits.MaxFileBytes / 1024 / 1024} MB.");

        var dataset = await db.FindDatasetAsync(request.DatasetId, cancellationToken);
        var open = await db.DatasetVersions
            .Where(v => v.DatasetId == dataset.Id && v.Status != DatasetVersionStatus.Ready &&
                        v.Status != DatasetVersionStatus.Failed)
            .ToListAsync(cancellationToken);
        if (open.Any(v => v.IsBusy))
            throw new ConflictException("Dataset đang xử lý một file khác, vui lòng thử lại sau.");

        var format = await DetectFormatAsync(request, cancellationToken);
        var now = clock.GetUtcNow();
        var versionId = Guid.NewGuid();
        var key = DatasetBlobKeys.Version(currentUser.TenantId, dataset.Id, versionId, format);

        await blobs.UploadAsync(key, request.Content, DatasetBlobKeys.ContentType(format), cancellationToken);
        try
        {
            // Version đang chờ mapping bị thay bằng file mới (người dùng không phải map file cũ nữa).
            foreach (var awaiting in open)
                awaiting.MarkFailed(ImportErrorReport.FileError(SupersededMessage), now);

            db.DatasetVersions.Add(new DatasetVersion(versionId, currentUser.TenantId, dataset.Id, key,
                Path.GetFileName(request.FileName), request.Length, format, currentUser.UserId, now));
            await events.PublishAsync(new DatasetUploaded(currentUser.TenantId, dataset.Id, versionId), cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            await blobs.DeleteAsync(key, CancellationToken.None);
            throw;
        }

        return new UploadAcceptedDto(versionId);
    }

    private static async Task<DatasetFileFormat> DetectFormatAsync(UploadDatasetFileCommand request, CancellationToken ct)
    {
        if (!request.Content.CanSeek)
            throw new InvalidOperationException("Stream upload phải seek được.");

        var head = new byte[FileSignature.HeadLength];
        var read = await request.Content.ReadAtLeastAsync(head, head.Length, throwOnEndOfStream: false, ct);
        request.Content.Position = 0;

        return FileSignature.Detect(request.FileName, head.AsSpan(0, read))
               ?? throw new ValidationException([new ValidationFailure("file",
                   "Chỉ nhận file .xlsx hoặc .csv mã hóa UTF-8.")]);
    }
}

public sealed record ListDatasetVersionsQuery(Guid DatasetId, int Page = 1, int PageSize = 20)
    : IRequest<PagedResult<DatasetVersionSummaryDto>>;

internal sealed class ListDatasetVersionsValidator : AbstractValidator<ListDatasetVersionsQuery>
{
    public ListDatasetVersionsValidator() => this.ApplyPagingRules(x => x.Page, x => x.PageSize);
}

internal sealed class ListDatasetVersionsHandler(IApplicationDbContext db)
    : IRequestHandler<ListDatasetVersionsQuery, PagedResult<DatasetVersionSummaryDto>>
{
    public async Task<PagedResult<DatasetVersionSummaryDto>> Handle(ListDatasetVersionsQuery request,
        CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.DatasetId, cancellationToken);
        var currentId = dataset.CurrentVersionId;
        return await db.DatasetVersions.AsNoTracking()
            .Where(v => v.DatasetId == dataset.Id)
            .OrderByDescending(v => v.CreatedAt)
            .Select(v => new DatasetVersionSummaryDto(v.Id, v.Status, v.OriginalFileName, v.FileSize, v.Format, v.RowCount,
                v.Id == currentId, v.CreatedAt, v.CompletedAt))
            .ToPagedResultAsync(request.Page, request.PageSize, cancellationToken);
    }
}

public sealed record GetDatasetVersionQuery(Guid DatasetId, Guid VersionId) : IRequest<DatasetVersionDto>;

internal sealed class GetDatasetVersionHandler(IApplicationDbContext db)
    : IRequestHandler<GetDatasetVersionQuery, DatasetVersionDto>
{
    public async Task<DatasetVersionDto> Handle(GetDatasetVersionQuery request, CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.DatasetId, cancellationToken);
        var v = await db.DatasetVersions.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Id == request.VersionId && x.DatasetId == dataset.Id, cancellationToken)
                ?? throw new NotFoundException("version", request.VersionId);
        return new DatasetVersionDto(v.Id, v.DatasetId, v.Status, v.OriginalFileName, v.FileSize, v.Format, v.RowCount,
            v.Id == dataset.CurrentVersionId, v.ErrorReport, v.DetectedColumns, v.Mapping, v.CreatedAt, v.StartedAt,
            v.CompletedAt);
    }
}

public sealed record ConfirmMappingCommand(Guid DatasetId, Guid VersionId, DatasetSchema Mapping) : IRequest;

internal sealed class ConfirmMappingValidator : AbstractValidator<ConfirmMappingCommand>
{
    public ConfirmMappingValidator() => RuleFor(x => x.Mapping).NotNull().WithMessage("Thiếu mapping");
}

internal sealed class ConfirmMappingHandler(IApplicationDbContext db, IEventPublisher events, TimeProvider clock)
    : IRequestHandler<ConfirmMappingCommand>
{
    public async Task Handle(ConfirmMappingCommand request, CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.DatasetId, cancellationToken);
        var version = await db.DatasetVersions
                          .FirstOrDefaultAsync(v => v.Id == request.VersionId && v.DatasetId == dataset.Id, cancellationToken)
                      ?? throw new NotFoundException("version", request.VersionId);
        if (version.Status != DatasetVersionStatus.AwaitingMapping)
            throw new ConflictException($"Version đang ở trạng thái {version.Status}, không thể xác nhận mapping.");

        var mapping = SchemaRules.Normalize(request.Mapping);
        var errors = SchemaRules.Validate(mapping, version.DetectedColumns!.Headers);
        if (errors.Count > 0)
            throw errors.ToValidationException();

        // Mapping được lưu cho dataset để các lần upload sau cùng tiêu đề tự import.
        dataset.UpdateSchema(mapping, clock.GetUtcNow());
        version.ConfirmMapping(mapping);
        await events.PublishAsync(new DatasetImportRequested(dataset.TenantId, dataset.Id, version.Id), cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
    }
}
