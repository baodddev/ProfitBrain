using MassTransit;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Datasets.Consumers;

/// <summary>Dataset đã xóa mềm → xóa fact_sales của mọi version và toàn bộ file. Idempotent, chạy lại an toàn.</summary>
internal sealed class DatasetDeletedConsumer(AppDbContext db, IBlobStorage blobs, TimeProvider clock)
    : IConsumer<DatasetDeleted>
{
    public async Task Consume(ConsumeContext<DatasetDeleted> context)
    {
        db.ChangeTracker.Clear();
        var message = context.Message;
        var ct = context.CancellationToken;
        var versionIds = db.DatasetVersions.Where(v => v.DatasetId == message.DatasetId).Select(v => v.Id);

        await db.FactSales.Where(f => versionIds.Contains(f.DatasetVersionId)).ExecuteDeleteAsync(ct);
        await db.DatasetVersions
            .Where(v => v.DatasetId == message.DatasetId && v.PurgedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(v => v.PurgedAt, clock.GetUtcNow()), ct);
        await blobs.DeletePrefixAsync(DatasetBlobKeys.DatasetPrefix(message.TenantId, message.DatasetId), ct);
    }
}
