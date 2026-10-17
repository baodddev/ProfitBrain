using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Domain.Analytics;

namespace ProfitBrain.Application.Analytics;

public sealed record KpiTargetDto(Guid Id, Guid DatasetId, string KpiCode, DateOnly Month, decimal Target);

public sealed record ListKpiTargetsQuery(Guid DatasetId, DateOnly Month) : IRequest<IReadOnlyList<KpiTargetDto>>;

internal sealed class ListKpiTargetsHandler(IApplicationDbContext db)
    : IRequestHandler<ListKpiTargetsQuery, IReadOnlyList<KpiTargetDto>>
{
    public async Task<IReadOnlyList<KpiTargetDto>> Handle(ListKpiTargetsQuery request, CancellationToken ct) =>
        await db.KpiTargets.AsNoTracking()
            .Where(t => t.DatasetId == request.DatasetId && t.Month == request.Month)
            .OrderBy(t => t.KpiCode)
            .Select(t => new KpiTargetDto(t.Id, t.DatasetId, t.KpiCode, t.Month, t.Target))
            .ToListAsync(ct);
}

/// <summary>Tạo hoặc sửa mục tiêu theo khoá (dataset, KPI, tháng).</summary>
public sealed record UpsertKpiTargetCommand(Guid DatasetId, DateOnly Month, string? KpiCode, decimal Target)
    : IRequest<KpiTargetDto>;

internal sealed class UpsertKpiTargetValidator : AbstractValidator<UpsertKpiTargetCommand>
{
    public UpsertKpiTargetValidator()
    {
        RuleFor(x => x.DatasetId).NotEmpty();
        RuleFor(x => x.Month.Day).Equal(1).WithMessage("Tháng phải là ngày đầu tháng.").OverridePropertyName("month");
        RuleFor(x => x.KpiCode).Must(c => AlertRule.TargetableKpis.Contains(c))
            .WithMessage("Chỉ đặt mục tiêu cho doanh thu, lợi nhuận gộp, số đơn hoặc số lượng bán.");
        RuleFor(x => x.Target).GreaterThan(0).WithMessage("Mục tiêu phải lớn hơn 0.");
    }
}

internal sealed class UpsertKpiTargetHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock)
    : IRequestHandler<UpsertKpiTargetCommand, KpiTargetDto>
{
    public async Task<KpiTargetDto> Handle(UpsertKpiTargetCommand request, CancellationToken ct)
    {
        await db.FindDatasetAsync(request.DatasetId, ct);
        var now = clock.GetUtcNow();
        var target = await db.KpiTargets.FirstOrDefaultAsync(t =>
            t.DatasetId == request.DatasetId && t.KpiCode == request.KpiCode && t.Month == request.Month, ct);
        if (target is null)
        {
            target = new KpiTarget(user.TenantId, request.DatasetId, request.KpiCode!, request.Month, request.Target,
                user.UserId, now);
            db.KpiTargets.Add(target);
        }
        else
        {
            target.Update(request.Target, user.UserId, now);
        }
        await db.SaveChangesAsync(ct);
        return new KpiTargetDto(target.Id, target.DatasetId, target.KpiCode, target.Month, target.Target);
    }
}

public sealed record DeleteKpiTargetCommand(Guid Id) : IRequest;

internal sealed class DeleteKpiTargetHandler(IApplicationDbContext db) : IRequestHandler<DeleteKpiTargetCommand>
{
    public async Task Handle(DeleteKpiTargetCommand request, CancellationToken ct)
    {
        if (await db.KpiTargets.Where(t => t.Id == request.Id).ExecuteDeleteAsync(ct) == 0)
            throw new NotFoundException("mục tiêu KPI", request.Id);
    }
}
