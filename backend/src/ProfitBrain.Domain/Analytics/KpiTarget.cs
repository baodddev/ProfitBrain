using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Analytics;

/// <summary>Mục tiêu tháng của một KPI cộng dồn trên một dataset; job mỗi giờ so tiến độ và cảnh báo.</summary>
public class KpiTarget : ITenantOwned
{
    private KpiTarget() { }

    public KpiTarget(Guid tenantId, Guid datasetId, string kpiCode, DateOnly month, decimal target, Guid userId,
        DateTimeOffset now)
    {
        Id = Guid.NewGuid();
        TenantId = tenantId;
        DatasetId = datasetId;
        KpiCode = kpiCode;
        Month = month;
        Update(target, userId, now);
    }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid DatasetId { get; private set; }
    public string KpiCode { get; private set; } = null!;

    /// <summary>Ngày đầu tháng.</summary>
    public DateOnly Month { get; private set; }

    public decimal Target { get; private set; }

    /// <summary>Người đặt/sửa gần nhất — người nhận cảnh báo.</summary>
    public Guid CreatedBy { get; private set; }

    public DateOnly? LastAlertedOn { get; private set; }
    public DateTimeOffset UpdatedAt { get; private set; }

    public void Update(decimal target, Guid userId, DateTimeOffset now)
    {
        Target = target;
        CreatedBy = userId;
        UpdatedAt = now;
    }

    public void MarkAlerted(DateOnly day) => LastAlertedOn = day;
}
