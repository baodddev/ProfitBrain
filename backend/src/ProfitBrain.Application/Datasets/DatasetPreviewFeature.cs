using System.Text.Json;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Application.Datasets;

public sealed record FactRowDto(
    DateOnly TxnDate,
    decimal Revenue,
    string? ProductCode,
    string? ProductName,
    string? Category,
    string? Region,
    string? Channel,
    string? CustomerSegment,
    decimal? Quantity,
    decimal? Cost,
    decimal? Discount,
    IReadOnlyDictionary<string, string?>? Extra);

public sealed record DatasetPreviewDto(Guid? VersionId, IReadOnlyList<FactRowDto> Rows);

public sealed record GetDatasetPreviewQuery(Guid DatasetId, int Limit = 100) : IRequest<DatasetPreviewDto>;

internal sealed class GetDatasetPreviewValidator : AbstractValidator<GetDatasetPreviewQuery>
{
    public GetDatasetPreviewValidator() => RuleFor(x => x.Limit).InclusiveBetween(1, 100).OverridePropertyName("limit");
}

internal sealed class GetDatasetPreviewHandler(IApplicationDbContext db)
    : IRequestHandler<GetDatasetPreviewQuery, DatasetPreviewDto>
{
    public async Task<DatasetPreviewDto> Handle(GetDatasetPreviewQuery request, CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.DatasetId, cancellationToken);
        if (dataset.CurrentVersionId is not { } versionId)
            return new DatasetPreviewDto(null, []);

        var rows = await db.FactSales.AsNoTracking()
            .Where(f => f.DatasetVersionId == versionId)
            .OrderBy(f => f.TxnDate).ThenBy(f => f.Id)
            .Take(request.Limit)
            .ToListAsync(cancellationToken);

        return new DatasetPreviewDto(versionId, rows.Select(f => new FactRowDto(f.TxnDate, f.Revenue, f.ProductCode,
                f.ProductName, f.Category, f.Region, f.Channel, f.CustomerSegment, f.Quantity, f.Cost, f.Discount,
                f.Extra is null ? null : JsonSerializer.Deserialize<Dictionary<string, string?>>(f.Extra)))
            .ToList());
    }
}
