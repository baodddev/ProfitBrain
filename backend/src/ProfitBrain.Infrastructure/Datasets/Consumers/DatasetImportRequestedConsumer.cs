using MassTransit;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Infrastructure.Datasets.Files;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Datasets.Consumers;

/// <summary>
/// Import toàn bộ file theo mapping_json. Chạy trong transaction của outbox: dữ liệu mới, trạng thái Ready,
/// current_version_id, dọn version cũ và DatasetVersionReady được commit cùng nhau. File có lỗi → rollback về savepoint,
/// chỉ lưu trạng thái Failed + báo cáo lỗi.
/// </summary>
internal sealed class DatasetImportRequestedConsumer(
    AppDbContext db,
    IBlobStorage blobs,
    ITabularFileReaderFactory readers,
    FactSalesBulkWriter writer,
    TimeProvider clock,
    ILogger<DatasetImportRequestedConsumer> logger) : IConsumer<DatasetImportRequested>
{
    private const string Savepoint = "import";

    public async Task Consume(ConsumeContext<DatasetImportRequested> context)
    {
        db.ChangeTracker.Clear();
        var message = context.Message;
        var ct = context.CancellationToken;

        var version = await db.DatasetVersions.FirstOrDefaultAsync(v => v.Id == message.VersionId, ct);
        if (version is not { Status: DatasetVersionStatus.Importing, Mapping: not null })
        {
            logger.LogInformation("Bỏ qua import version {VersionId}: trạng thái {Status}", message.VersionId,
                version?.Status);
            return;
        }

        var dataset = await db.Datasets.FirstOrDefaultAsync(d => d.Id == message.DatasetId, ct);
        if (dataset is null)
        {
            version.MarkFailed(ImportErrorReport.FileError("Dataset đã bị xóa."), clock.GetUtcNow());
            await db.SaveChangesAsync(ct);
            return;
        }

        var transaction = db.Database.CurrentTransaction
                          ?? throw new InvalidOperationException("Consumer import phải chạy trong transaction của EF Outbox.");
        await transaction.CreateSavepointAsync(Savepoint, ct);

        ImportOutcome outcome;
        try
        {
            await using var file = await TempFile.DownloadAsync(blobs, version.FilePath, ct);
            using var reader = readers.Open(file.Path, version.Format);
            outcome = await writer.WriteAsync(message.TenantId, version.Id, reader, version.Mapping, ct);
        }
        catch (InvalidDatasetFileException e)
        {
            outcome = ImportOutcome.Failed(ImportErrorReport.FileError(e.Message));
        }

        var now = clock.GetUtcNow();
        if (outcome.Report is { } report)
        {
            await transaction.RollbackToSavepointAsync(Savepoint, ct);
            version.MarkFailed(report, now);
            logger.LogInformation("Import version {VersionId} thất bại: {TotalErrors} lỗi", version.Id, report.TotalErrors);
        }
        else
        {
            version.MarkReady(outcome.RowCount, now);
            dataset.SetCurrentVersion(version.Id, now);
            await PurgeOldVersionsAsync(dataset.Id, version.Id, now, ct);
            await context.Publish(new DatasetVersionReady(message.TenantId, message.DatasetId, message.VersionId), ct);
            logger.LogInformation("Import version {VersionId} xong: {RowCount} dòng", version.Id, outcome.RowCount);
        }

        await db.SaveChangesAsync(ct);
    }

    /// <summary>Giữ dữ liệu của <see cref="DatasetLimits.KeepReadyVersions"/> version Ready mới nhất (tính cả version vừa import).</summary>
    private async Task PurgeOldVersionsAsync(Guid datasetId, Guid currentVersionId, DateTimeOffset now, CancellationToken ct)
    {
        var older = await db.DatasetVersions
            .Where(v => v.DatasetId == datasetId && v.Id != currentVersionId &&
                        v.Status == DatasetVersionStatus.Ready && v.PurgedAt == null)
            .OrderByDescending(v => v.CompletedAt)
            .ToListAsync(ct);
        var toPurge = older.Skip(DatasetLimits.KeepReadyVersions - 1).ToList();
        if (toPurge.Count == 0)
            return;

        var ids = toPurge.Select(v => v.Id).ToList();
        await db.FactSales.Where(f => ids.Contains(f.DatasetVersionId)).ExecuteDeleteAsync(ct);
        foreach (var v in toPurge)
            v.MarkPurged(now);
    }
}
