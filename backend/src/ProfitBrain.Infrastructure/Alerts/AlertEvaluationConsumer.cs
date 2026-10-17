using System.Globalization;
using MassTransit;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Analytics;
using ProfitBrain.Contracts.Alerts;
using ProfitBrain.Domain.Notifications;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.Infrastructure.Reports;

namespace ProfitBrain.Infrastructure.Alerts;

/// <summary>
/// So KPI tháng (từ ngày 1 tới hết hôm qua, đọc current_sales) với mục tiêu theo tiến độ; chậm thì báo cho người đặt
/// mục tiêu. Mỗi mục tiêu cảnh báo tối đa một lần mỗi ngày (<c>last_alerted_on</c>), nên chạy lại cùng ngày vô hại.
/// </summary>
internal sealed class AlertEvaluationConsumer(AppDbContext db, TimeProvider clock) : IConsumer<AlertEvaluationRequested>
{
    public async Task Consume(ConsumeContext<AlertEvaluationRequested> context)
    {
        var ct = context.CancellationToken;
        var today = context.Message.Today;
        var month = new DateOnly(today.Year, today.Month, 1);

        var targets = await db.KpiTargets.Where(t => t.Month == month && t.LastAlertedOn != today).ToListAsync(ct);
        if (targets.Count == 0)
            return;

        var datasetIds = targets.Select(t => t.DatasetId).Distinct().ToList();
        var datasets = await db.Datasets.Where(d => datasetIds.Contains(d.Id) && d.CurrentVersionId != null)
            .ToDictionaryAsync(d => d.Id, d => d.Name, ct);
        var now = clock.GetUtcNow();

        foreach (var group in targets.Where(t => datasets.ContainsKey(t.DatasetId)).GroupBy(t => t.DatasetId))
        {
            var totals = await KpiQueries.TotalsAsync(
                db.CurrentSales.Where(s => s.DatasetId == group.Key && s.TxnDate >= month && s.TxnDate < today), ct);
            foreach (var target in group)
            {
                if (AlertRule.ExpectedToDate(target.Target, target.Month, today) is not { } expected)
                    continue;
                var actual = AlertRule.Actual(totals, target.KpiCode);
                if (actual >= expected)
                    continue;

                var label = ReportLabels.KpiLabel(target.KpiCode);
                db.Notifications.Add(Notification.Create(target.TenantId, target.CreatedBy, NotificationTypes.KpiAlert,
                    $"KPI chậm tiến độ: {label}",
                    $"{label} tháng {month.ToString("MM/yyyy", CultureInfo.InvariantCulture)} của {datasets[group.Key]} " +
                    $"đạt {ReportLabels.Number(actual)}, thấp hơn mức cần đạt theo tiến độ {ReportLabels.Number(expected)} " +
                    $"(mục tiêu {ReportLabels.Number(target.Target)}).",
                    $"/dashboard?dataset={target.DatasetId}", now));
                target.MarkAlerted(today);
            }
        }
        await db.SaveChangesAsync(ct);
    }
}
