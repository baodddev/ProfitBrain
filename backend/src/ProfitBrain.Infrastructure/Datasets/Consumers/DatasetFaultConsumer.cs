using MassTransit;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Datasets.Consumers;

/// <summary>Hết lượt retry vì lỗi hạ tầng → version chuyển Failed để người dùng biết và upload lại.</summary>
internal sealed class DatasetFaultConsumer(AppDbContext db, TimeProvider clock, ILogger<DatasetFaultConsumer> logger)
    : IConsumer<Fault<DatasetUploaded>>, IConsumer<Fault<DatasetImportRequested>>
{
    public const string SystemErrorMessage = "Lỗi hệ thống khi xử lý file, vui lòng thử lại.";

    public Task Consume(ConsumeContext<Fault<DatasetUploaded>> context) =>
        MarkFailedAsync(context.Message.Message.VersionId, context.Message, context.CancellationToken);

    public Task Consume(ConsumeContext<Fault<DatasetImportRequested>> context) =>
        MarkFailedAsync(context.Message.Message.VersionId, context.Message, context.CancellationToken);

    private async Task MarkFailedAsync(Guid versionId, Fault fault, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        var version = await db.DatasetVersions.FirstOrDefaultAsync(v => v.Id == versionId, ct);
        if (version is null || !version.IsInProgress)
            return;

        logger.LogError("Xử lý version {VersionId} thất bại sau khi retry: {Error}", versionId,
            fault.Exceptions.FirstOrDefault()?.Message);
        version.MarkFailed(ImportErrorReport.FileError(SystemErrorMessage), clock.GetUtcNow());
        await db.SaveChangesAsync(ct);
    }
}
