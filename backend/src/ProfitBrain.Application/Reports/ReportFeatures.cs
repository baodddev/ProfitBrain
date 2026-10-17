using System.Text.Json;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Analytics;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Common.Models;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Contracts.Reports;
using ProfitBrain.Domain.Reports;

namespace ProfitBrain.Application.Reports;

/// <summary>Key blob của file báo cáo do server sinh (cùng bucket với dataset).</summary>
public static class ReportBlobKeys
{
    public const string PdfType = "application/pdf";
    public const string XlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    public static string Pdf(Guid tenantId, Guid reportId) => $"tenants/{tenantId}/reports/{reportId}.pdf";

    public static string Xlsx(Guid tenantId, Guid reportId) => $"tenants/{tenantId}/reports/{reportId}.xlsx";
}

public sealed record ReportDto(
    Guid Id,
    string Type,
    Guid DatasetId,
    string DatasetName,
    DateOnly From,
    DateOnly To,
    string? Region,
    ReportStatus Status,
    string? Error,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt,
    JsonElement? Result);

public sealed record CreateReportCommand(string? Type, DateOnly From, DateOnly To, string? Region, IReadOnlyList<Guid>? DatasetIds)
    : IRequest<Guid>;

internal sealed class CreateReportValidator : AbstractValidator<CreateReportCommand>
{
    public CreateReportValidator()
    {
        RuleFor(x => x.Type).Equal(Report.AiSummary).WithMessage("Loại báo cáo không hợp lệ.");
        // Agent chỉ nhận đúng 1 dataset (spec 5.1).
        RuleFor(x => x.DatasetIds).NotNull().Must(ids => ids is { Count: 1 } && ids[0] != Guid.Empty)
            .WithMessage("Chọn đúng một dataset.");
        RuleFor(x => x.From).LessThanOrEqualTo(x => x.To).WithMessage("Ngày bắt đầu phải trước ngày kết thúc.");
        RuleFor(x => x.To.DayNumber - x.From.DayNumber).LessThanOrEqualTo(AnalyticsFilterRules.MaxRangeDays)
            .WithMessage("Khoảng thời gian tối đa 10 năm.").OverridePropertyName("to");
        RuleFor(x => x.Region).MaximumLength(500);
    }
}

internal sealed class CreateReportHandler(IApplicationDbContext db, ICurrentUser user, IEventPublisher events, TimeProvider clock)
    : IRequestHandler<CreateReportCommand, Guid>
{
    public async Task<Guid> Handle(CreateReportCommand request, CancellationToken ct)
    {
        var dataset = await db.FindDatasetAsync(request.DatasetIds![0], ct);
        if (dataset.CurrentVersionId is null)
            throw new ConflictException("Dataset chưa có dữ liệu sẵn sàng.");

        var region = string.IsNullOrWhiteSpace(request.Region) ? null : request.Region.Trim();
        var report = Report.Request(user.TenantId, dataset.Id, user.UserId, request.From, request.To, region, clock.GetUtcNow());
        db.Reports.Add(report);
        await events.PublishAsync(new ReportRequested(report.TenantId, report.Id), ct);
        await db.SaveChangesAsync(ct);
        return report.Id;
    }
}

/// <summary>Báo cáo dùng chung trong tenant (khác phiên chat của riêng người tạo).</summary>
public sealed record ListReportsQuery(int Page = 1, int PageSize = 20) : IRequest<PagedResult<ReportDto>>;

internal sealed class ListReportsValidator : AbstractValidator<ListReportsQuery>
{
    public ListReportsValidator() => this.ApplyPagingRules(x => x.Page, x => x.PageSize);
}

internal sealed class ListReportsHandler(IApplicationDbContext db) : IRequestHandler<ListReportsQuery, PagedResult<ReportDto>>
{
    public Task<PagedResult<ReportDto>> Handle(ListReportsQuery request, CancellationToken ct) =>
        (from r in db.Reports.AsNoTracking()
         join d in db.Datasets.IgnoreQueryFilters() on r.DatasetId equals d.Id
         orderby r.CreatedAt descending
         select new ReportDto(r.Id, r.Type, r.DatasetId, d.Name, r.From, r.To, r.Region, r.Status, r.Error,
             r.CreatedAt, r.CompletedAt, null))
        .ToPagedResultAsync(request.Page, request.PageSize, ct);
}

public sealed record GetReportQuery(Guid Id) : IRequest<ReportDto>;

internal sealed class GetReportHandler(IApplicationDbContext db) : IRequestHandler<GetReportQuery, ReportDto>
{
    public async Task<ReportDto> Handle(GetReportQuery request, CancellationToken ct)
    {
        var row = await (from report in db.Reports.AsNoTracking()
                         join d in db.Datasets.IgnoreQueryFilters() on report.DatasetId equals d.Id
                         where report.Id == request.Id
                         select new { Report = report, DatasetName = d.Name })
                  .FirstOrDefaultAsync(ct)
                  ?? throw new NotFoundException("báo cáo", request.Id);
        var r = row.Report;
        JsonElement? result = r.Result is null ? null : JsonDocument.Parse(r.Result).RootElement.Clone();
        return new ReportDto(r.Id, r.Type, r.DatasetId, row.DatasetName, r.From, r.To, r.Region, r.Status, r.Error,
            r.CreatedAt, r.CompletedAt, result);
    }
}

public sealed record ReportFile(Stream Content, string ContentType, string FileName);

public sealed record GetReportFileQuery(Guid Id, string? Format) : IRequest<ReportFile>;

internal sealed class GetReportFileValidator : AbstractValidator<GetReportFileQuery>
{
    public GetReportFileValidator() =>
        RuleFor(x => x.Format).Must(f => f is "pdf" or "xlsx").WithMessage("Định dạng phải là pdf hoặc xlsx.");
}

internal sealed class GetReportFileHandler(IApplicationDbContext db, IBlobStorage blobs) : IRequestHandler<GetReportFileQuery, ReportFile>
{
    public async Task<ReportFile> Handle(GetReportFileQuery request, CancellationToken ct)
    {
        var report = await db.Reports.AsNoTracking().FirstOrDefaultAsync(r => r.Id == request.Id, ct)
                     ?? throw new NotFoundException("báo cáo", request.Id);
        if (report.Status != ReportStatus.Completed)
            throw new ConflictException("Báo cáo chưa sẵn sàng.");

        var pdf = request.Format == "pdf";
        var key = pdf ? report.PdfKey! : report.XlsxKey!;
        var fileName = $"bao-cao-{report.From:yyyyMMdd}-{report.To:yyyyMMdd}.{request.Format}";
        return new ReportFile(await blobs.OpenReadAsync(key, ct), pdf ? ReportBlobKeys.PdfType : ReportBlobKeys.XlsxType, fileName);
    }
}
