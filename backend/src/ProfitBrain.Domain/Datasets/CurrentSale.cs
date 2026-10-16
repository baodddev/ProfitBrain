using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Datasets;

/// <summary>
/// Một dòng của view <c>current_sales</c>: dữ liệu version hiện hành của dataset chưa xóa.
/// Dashboard và AI Agent cùng đọc view này nên số liệu hai bên luôn khớp.
/// </summary>
public class CurrentSale : ITenantOwned
{
    private CurrentSale() { }

    public Guid TenantId { get; private set; }
    public Guid DatasetId { get; private set; }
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
}
