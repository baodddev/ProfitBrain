namespace ProfitBrain.Domain.Datasets;

public enum DatasetFieldType
{
    Date,
    Decimal,
    Text
}

public sealed record DatasetField(string Key, DatasetFieldType Type, bool Required, string Label);

/// <summary>Các trường chuẩn của <c>fact_sales</c> mà cột trong file có thể map vào.</summary>
public static class DatasetFields
{
    public const string TxnDate = "txn_date";
    public const string Revenue = "revenue";
    public const string ProductCode = "product_code";
    public const string ProductName = "product_name";
    public const string Category = "category";
    public const string Region = "region";
    public const string Channel = "channel";
    public const string CustomerSegment = "customer_segment";
    public const string Quantity = "quantity";
    public const string Cost = "cost";
    public const string Discount = "discount";

    public static readonly IReadOnlyList<DatasetField> All =
    [
        new(TxnDate, DatasetFieldType.Date, true, "Ngày giao dịch"),
        new(Revenue, DatasetFieldType.Decimal, true, "Doanh thu"),
        new(ProductCode, DatasetFieldType.Text, false, "Mã sản phẩm"),
        new(ProductName, DatasetFieldType.Text, false, "Tên sản phẩm"),
        new(Category, DatasetFieldType.Text, false, "Danh mục"),
        new(Region, DatasetFieldType.Text, false, "Khu vực"),
        new(Channel, DatasetFieldType.Text, false, "Kênh bán"),
        new(CustomerSegment, DatasetFieldType.Text, false, "Phân khúc khách hàng"),
        new(Quantity, DatasetFieldType.Decimal, false, "Số lượng"),
        new(Cost, DatasetFieldType.Decimal, false, "Giá vốn"),
        new(Discount, DatasetFieldType.Decimal, false, "Chiết khấu")
    ];

    public static DatasetField? Find(string key) => All.FirstOrDefault(f => f.Key == key);
}
