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

public sealed record DatasetDto(
    Guid Id,
    string Name,
    string? Description,
    string SourceType,
    DatasetSchema? Schema,
    Guid? CurrentVersionId,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public sealed record DatasetSummaryDto(
    Guid Id,
    string Name,
    string? Description,
    Guid? CurrentVersionId,
    int? RowCount,
    DateOnly? MinDate,
    DateOnly? MaxDate,
    DateTimeOffset? LastImportedAt,
    DateTimeOffset CreatedAt);

public sealed record DatasetFieldDto(string Key, DatasetFieldType Type, bool Required, string Label);

internal static class DatasetMapping
{
    public static DatasetDto ToDto(this Dataset d) =>
        new(d.Id, d.Name, d.Description, d.SourceType, d.Schema, d.CurrentVersionId, d.CreatedAt, d.UpdatedAt);

    public static async Task<Dataset> FindDatasetAsync(this IApplicationDbContext db, Guid id, CancellationToken ct) =>
        await db.Datasets.FirstOrDefaultAsync(d => d.Id == id, ct) ?? throw new NotFoundException("dataset", id);

    public static ValidationException ToValidationException(this IEnumerable<SchemaError> errors) =>
        new(errors.Select(e => new ValidationFailure(e.Property, e.Message)));
}

public sealed record ListDatasetsQuery(int Page = 1, int PageSize = 20, string? Search = null)
    : IRequest<PagedResult<DatasetSummaryDto>>;

internal sealed class ListDatasetsValidator : AbstractValidator<ListDatasetsQuery>
{
    public ListDatasetsValidator()
    {
        this.ApplyPagingRules(x => x.Page, x => x.PageSize);
        RuleFor(x => x.Search).MaximumLength(200);
    }
}

internal sealed class ListDatasetsHandler(IApplicationDbContext db)
    : IRequestHandler<ListDatasetsQuery, PagedResult<DatasetSummaryDto>>
{
    public Task<PagedResult<DatasetSummaryDto>> Handle(ListDatasetsQuery request, CancellationToken cancellationToken)
    {
        var query = db.Datasets.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToUpper();
            query = query.Where(d => d.Name.ToUpper().Contains(term));
        }

        return (from d in query
                orderby d.UpdatedAt descending
                let v = db.DatasetVersions.FirstOrDefault(x => x.Id == d.CurrentVersionId)
                select new DatasetSummaryDto(
                    d.Id,
                    d.Name,
                    d.Description,
                    d.CurrentVersionId,
                    v != null ? v.RowCount : null,
                    db.FactSales.Where(f => f.DatasetVersionId == d.CurrentVersionId).Min(f => (DateOnly?)f.TxnDate),
                    db.FactSales.Where(f => f.DatasetVersionId == d.CurrentVersionId).Max(f => (DateOnly?)f.TxnDate),
                    v != null ? v.CompletedAt : null,
                    d.CreatedAt))
            .ToPagedResultAsync(request.Page, request.PageSize, cancellationToken);
    }
}

public sealed record CreateDatasetCommand(string Name, string? Description) : IRequest<DatasetDto>;

internal sealed class CreateDatasetValidator : AbstractValidator<CreateDatasetCommand>
{
    public CreateDatasetValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Tên dataset không được để trống").MaximumLength(200);
        RuleFor(x => x.Description).MaximumLength(1000);
    }
}

internal sealed class CreateDatasetHandler(IApplicationDbContext db, ICurrentUser currentUser, TimeProvider clock)
    : IRequestHandler<CreateDatasetCommand, DatasetDto>
{
    public async Task<DatasetDto> Handle(CreateDatasetCommand request, CancellationToken cancellationToken)
    {
        var name = request.Name.Trim();
        var normalized = name.ToUpper();
        if (await db.Datasets.AnyAsync(d => d.Name.ToUpper() == normalized, cancellationToken))
            throw new ConflictException("Đã có dataset tên này.");

        var dataset = new Dataset(currentUser.TenantId, name, request.Description, currentUser.UserId, clock.GetUtcNow());
        db.Datasets.Add(dataset);
        await db.SaveChangesAsync(cancellationToken);
        return dataset.ToDto();
    }
}

public sealed record GetDatasetQuery(Guid Id) : IRequest<DatasetDto>;

internal sealed class GetDatasetHandler(IApplicationDbContext db) : IRequestHandler<GetDatasetQuery, DatasetDto>
{
    public async Task<DatasetDto> Handle(GetDatasetQuery request, CancellationToken cancellationToken) =>
        (await db.FindDatasetAsync(request.Id, cancellationToken)).ToDto();
}

public sealed record DeleteDatasetCommand(Guid Id) : IRequest;

internal sealed class DeleteDatasetHandler(IApplicationDbContext db, IEventPublisher events, TimeProvider clock)
    : IRequestHandler<DeleteDatasetCommand>
{
    public async Task Handle(DeleteDatasetCommand request, CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.Id, cancellationToken);
        var busy = await db.DatasetVersions.AnyAsync(v => v.DatasetId == dataset.Id &&
            (v.Status == DatasetVersionStatus.Pending || v.Status == DatasetVersionStatus.Analyzing ||
             v.Status == DatasetVersionStatus.Importing), cancellationToken);
        if (busy)
            throw new ConflictException("Dataset đang xử lý file, vui lòng thử lại sau.");

        dataset.Delete(clock.GetUtcNow());
        await events.PublishAsync(new DatasetDeleted(dataset.TenantId, dataset.Id), cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
    }
}

public sealed record UpdateDatasetSchemaCommand(Guid Id, DatasetSchema Schema) : IRequest;

internal sealed class UpdateDatasetSchemaValidator : AbstractValidator<UpdateDatasetSchemaCommand>
{
    public UpdateDatasetSchemaValidator()
    {
        RuleFor(x => x.Schema).NotNull().WithMessage("Thiếu mapping")
            .Custom((schema, context) =>
            {
                if (schema is null)
                    return;
                foreach (var error in SchemaRules.Validate(SchemaRules.Normalize(schema), headers: null))
                    context.AddFailure(error.Property, error.Message);
            });
    }
}

internal sealed class UpdateDatasetSchemaHandler(IApplicationDbContext db, TimeProvider clock)
    : IRequestHandler<UpdateDatasetSchemaCommand>
{
    public async Task Handle(UpdateDatasetSchemaCommand request, CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.Id, cancellationToken);
        dataset.UpdateSchema(SchemaRules.Normalize(request.Schema), clock.GetUtcNow());
        await db.SaveChangesAsync(cancellationToken);
    }
}

public sealed record ListDatasetFieldsQuery : IRequest<IReadOnlyList<DatasetFieldDto>>;

internal sealed class ListDatasetFieldsHandler : IRequestHandler<ListDatasetFieldsQuery, IReadOnlyList<DatasetFieldDto>>
{
    public Task<IReadOnlyList<DatasetFieldDto>> Handle(ListDatasetFieldsQuery request, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<DatasetFieldDto>>(
            DatasetFields.All.Select(f => new DatasetFieldDto(f.Key, f.Type, f.Required, f.Label)).ToList());
}
