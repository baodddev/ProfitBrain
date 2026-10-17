using System.Data;
using MassTransit;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Contracts;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Contracts.Reports;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.Infrastructure.Messaging;

/// <summary>
/// Đặt tenant của message vào scope trước khi consumer chạy, để Global Query Filter và RLS áp đúng tenant.
/// Outbox của MassTransit có thể đã mở connection trước filter này, nên phải đặt lại <c>app.tenant_id</c> ngay.
/// Message không có tenant bị từ chối (fail closed).
/// </summary>
internal sealed class TenantConsumeFilter<T>(
    MessageTenantContext tenant, AppDbContext db, TenantConnectionInterceptor interceptor)
    : IFilter<ConsumeContext<T>> where T : class
{
    public async Task Send(ConsumeContext<T> context, IPipe<ConsumeContext<T>> next)
    {
        var tenantId = TenantOf(context.Message)
            ?? throw new InvalidOperationException($"Message {typeof(T).Name} không có TenantId.");
        tenant.Set(tenantId);

        var connection = db.Database.GetDbConnection();
        if (connection.State == ConnectionState.Open)
            await interceptor.ApplyAsync(connection, context.CancellationToken);

        await next.Send(context);
    }

    public void Probe(ProbeContext context) => context.CreateFilterScope("tenant");

    internal static Guid? TenantOf(object message) => message switch
    {
        ITenantMessage m => m.TenantId,
        Fault<DatasetUploaded> f => f.Message.TenantId,
        Fault<DatasetImportRequested> f => f.Message.TenantId,
        Fault<ReportRequested> f => f.Message.TenantId,
        _ => null
    };
}
