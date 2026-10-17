using MassTransit;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ProfitBrain.Contracts.Alerts;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Alerts;

public sealed class AlertOptions
{
    public const string SectionName = "Alerts";

    public TimeSpan Interval { get; set; } = TimeSpan.FromHours(1);
}

/// <summary>
/// Mỗi giờ (và ngay khi Worker khởi động) publish <see cref="AlertEvaluationRequested"/> cho từng tenant, để việc so KPI
/// chạy trong consumer đã gắn tenant (query filter + RLS). Gửi thẳng qua bus, không qua outbox: đây chỉ là trigger,
/// gửi trùng vô hại.
/// </summary>
public sealed class AlertScheduler(
    IServiceScopeFactory scopes, IBus bus, TimeProvider clock, IOptions<AlertOptions> options, ILogger<AlertScheduler> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(options.Value.Interval, clock);
        do
        {
            try
            {
                await RunOnceAsync(stoppingToken);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogError(e, "Không lên lịch được đợt đánh giá cảnh báo KPI");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    public async Task RunOnceAsync(CancellationToken ct)
    {
        // shortcut: "hôm nay" theo giờ máy Worker; cần múi giờ theo tenant thì lưu nó trong tenants và tính ở đây.
        var today = DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
        List<Guid> tenantIds;
        using (var scope = scopes.CreateScope())
        {
            // Bảng tenants không có RLS/filter tenant nên đọc được khi chưa gắn tenant.
            tenantIds = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Tenants
                .Select(t => t.Id).ToListAsync(ct);
        }
        foreach (var tenantId in tenantIds)
            await bus.Publish(new AlertEvaluationRequested(tenantId, today), ct);
    }
}
