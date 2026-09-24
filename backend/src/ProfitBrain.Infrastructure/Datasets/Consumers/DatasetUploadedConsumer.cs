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
/// Đọc tiêu đề + 20 dòng mẫu, gợi ý mapping. Nếu mapping đã lưu của dataset khớp tiêu đề thì chuyển thẳng sang import.
/// Chạy trong transaction của outbox: đổi trạng thái và publish message được commit cùng nhau.
/// </summary>
internal sealed class DatasetUploadedConsumer(
    AppDbContext db,
    IBlobStorage blobs,
    ITabularFileReaderFactory readers,
    TimeProvider clock,
    ILogger<DatasetUploadedConsumer> logger) : IConsumer<DatasetUploaded>
{
    public async Task Consume(ConsumeContext<DatasetUploaded> context)
    {
        // Retry có thể dùng lại scope → bỏ entity đã sửa ở lần thử trước để đọc lại trạng thái thật trong DB.
        db.ChangeTracker.Clear();
        var message = context.Message;
        var ct = context.CancellationToken;

        var version = await db.DatasetVersions.FirstOrDefaultAsync(v => v.Id == message.VersionId, ct);
        if (version is not { Status: DatasetVersionStatus.Pending })
        {
            logger.LogInformation("Bỏ qua phân tích version {VersionId}: trạng thái {Status}", message.VersionId,
                version?.Status);
            return;
        }

        var now = clock.GetUtcNow();
        var dataset = await db.Datasets.FirstOrDefaultAsync(d => d.Id == message.DatasetId, ct);
        if (dataset is null)
        {
            version.MarkFailed(ImportErrorReport.FileError("Dataset đã bị xóa."), now);
            await db.SaveChangesAsync(ct);
            return;
        }

        version.StartAnalysis(now);
        try
        {
            await using var file = await TempFile.DownloadAsync(blobs, version.FilePath, ct);
            using var reader = readers.Open(file.Path, version.Format);

            var samples = new List<IReadOnlyList<object?>>();
            while (samples.Count < DatasetLimits.SampleRows && reader.Read())
            {
                if (!RowMapper.IsBlank(reader.Current))
                    samples.Add(reader.Current.ToArray());
            }

            var detected = DatasetAnalysis.Build(reader.Headers, samples,
                dataset.Schema?.Culture ?? DatasetSchema.DefaultCulture);
            var autoMapping = dataset.Schema is { } saved && SchemaRules.Validate(saved, reader.Headers).Count == 0
                ? saved
                : null;
            version.CompleteAnalysis(detected, autoMapping);

            if (autoMapping is not null)
                await context.Publish(new DatasetImportRequested(message.TenantId, message.DatasetId, message.VersionId), ct);
        }
        catch (InvalidDatasetFileException e)
        {
            version.MarkFailed(ImportErrorReport.FileError(e.Message), now);
        }

        await db.SaveChangesAsync(ct);
    }
}
