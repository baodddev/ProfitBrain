using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Datasets;

/// <summary>Một dòng dữ liệu bán hàng đã chuẩn hóa. Chỉ đọc qua EF; Worker ghi bằng COPY.</summary>
public class FactSale : ITenantOwned
{
    private FactSale() { }

    public long Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid DatasetVersionId { get; private set; }
    public DateOnly TxnDate { get; private set; }
    public string? ProductCode { get; private set; }
    public string? ProductName { get; private set; }
    public string? Category { get; private set; }
    public string? Region { get; private set; }
    public string? Channel { get; private set; }
    public string? CustomerSegment { get; private set; }
    public decimal? Quantity { get; private set; }
    public decimal Revenue { get; private set; }
    public decimal? Cost { get; private set; }
    public decimal? Discount { get; private set; }

    /// <summary>jsonb: cột bổ sung do người dùng chọn giữ lại.</summary>
    public string? Extra { get; private set; }
}
