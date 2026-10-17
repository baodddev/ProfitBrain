using System.Globalization;
using MassTransit;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Reports;
using ProfitBrain.Contracts.Reports;
using ProfitBrain.Domain.Notifications;
using ProfitBrain.Domain.Reports;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Reports;

/// <summary>
/// Gọi agent <c>POST /report</c>, sinh PDF + Excel lên blob rồi chuyển báo cáo Completed và báo cho người tạo.
/// Idempotent: message giao lại khi báo cáo đã xong thì bỏ qua; key blob cố định nên retry ghi đè cùng file.
/// Lỗi nào cũng ném ra để MassTransit retry; hết lượt → <see cref="ReportFaultConsumer"/>.
/// </summary>
internal sealed class ReportGenerationConsumer(
    AppDbContext db, IAiAgentClient agent, IBlobStorage blobs, TimeProvider clock, ILogger<ReportGenerationConsumer> logger)
    : IConsumer<ReportRequested>
{
    public async Task Consume(ConsumeContext<ReportRequested> context)
    {
        var ct = context.CancellationToken;
        var report = await db.Reports.FirstOrDefaultAsync(r => r.Id == context.Message.ReportId, ct);
        if (report is not { Status: ReportStatus.Pending })
            return;

        var datasetName = await db.Datasets.IgnoreQueryFilters()
            .Where(d => d.Id == report.DatasetId).Select(d => d.Name).FirstAsync(ct);

        var json = await agent.ReportAsync(
            new AgentReportRequest(report.From, report.To, report.Region, new AgentScope(report.TenantId, [report.DatasetId])), ct);
        var parsed = AgentReport.Parse(json);

        var pdfKey = ReportBlobKeys.Pdf(report.TenantId, report.Id);
        var xlsxKey = ReportBlobKeys.Xlsx(report.TenantId, report.Id);
        await UploadAsync(pdfKey, ReportPdfRenderer.Render(parsed, datasetName), ReportBlobKeys.PdfType, ct);
        await UploadAsync(xlsxKey, ReportExcelRenderer.Render(parsed, datasetName), ReportBlobKeys.XlsxType, ct);

        var now = clock.GetUtcNow();
        report.Complete(json.GetRawText(), pdfKey, xlsxKey, now);
        db.Notifications.Add(Notification.Create(report.TenantId, report.CreatedBy, NotificationTypes.ReportCompleted,
            "Báo cáo đã sẵn sàng",
            $"Báo cáo {datasetName} từ {Date(report.From)} đến {Date(report.To)} đã tạo xong.",
            $"/reports/{report.Id}", now));
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Đã tạo báo cáo {ReportId}", report.Id);
    }

    private async Task UploadAsync(string key, byte[] content, string contentType, CancellationToken ct)
    {
        using var stream = new MemoryStream(content);
        await blobs.UploadAsync(key, stream, contentType, ct);
    }

    internal static string Date(DateOnly d) => d.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);
}

/// <summary>Hết lượt retry (message đã vào queue _error) → báo cáo Failed và báo cho người tạo.</summary>
internal sealed class ReportFaultConsumer(AppDbContext db, TimeProvider clock, ILogger<ReportFaultConsumer> logger)
    : IConsumer<Fault<ReportRequested>>
{
    public const string FailedMessage = "Không tạo được báo cáo, vui lòng thử lại.";

    public async Task Consume(ConsumeContext<Fault<ReportRequested>> context)
    {
        var ct = context.CancellationToken;
        db.ChangeTracker.Clear();
        var report = await db.Reports.FirstOrDefaultAsync(r => r.Id == context.Message.Message.ReportId, ct);
        if (report is not { Status: ReportStatus.Pending })
            return;

        logger.LogError("Tạo báo cáo {ReportId} thất bại sau khi retry: {Error}", report.Id,
            context.Message.Exceptions.FirstOrDefault()?.Message);
        var now = clock.GetUtcNow();
        report.Fail(FailedMessage, now);
        db.Notifications.Add(Notification.Create(report.TenantId, report.CreatedBy, NotificationTypes.ReportFailed,
            "Tạo báo cáo thất bại",
            $"Báo cáo từ {ReportGenerationConsumer.Date(report.From)} đến {ReportGenerationConsumer.Date(report.To)} không tạo được, vui lòng thử lại.",
            $"/reports/{report.Id}", now));
        await db.SaveChangesAsync(ct);
    }
}
