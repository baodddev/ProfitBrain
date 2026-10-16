using System.Text;
using ClosedXML.Excel;

namespace ProfitBrain.IntegrationTests.Support;

internal static class DatasetTestFiles
{
    public const string Header = "Ngày,Mã SP,Tên sản phẩm,Khu vực,Số lượng,Doanh thu,Giá vốn,Ghi chú";

    public static byte[] Csv(params string[] lines) => Encoding.UTF8.GetBytes(string.Join('\n', lines) + "\n");

    public static byte[] SalesCsv() => Csv(Header,
        "05/03/2026,SP01,Áo thun,Hà Nội,2,\"1.234.567,5\",800.000,Khách quen",
        "06/03/2026,SP02,Quần jean,HCM,1,500.000,300.000,",
        "07/03/2026,SP01,Áo thun,Đà Nẵng,3,\"750.000\",450.000,Khuyến mãi");

    public const string KpiHeader = "txn_date,product_name,category,region,channel,quantity,revenue,cost,discount";

    /// <summary>Số liệu KPI tính tay được; dòng B thiếu cost (tính như cost = 0, giống agent).</summary>
    public static byte[] KpiCsv() => Csv(KpiHeader,
        "2025-01-10,A,X,Bắc,Web,2,1000,600,10",
        "2025-01-20,B,Y,Nam,Shop,1,500,,0",
        "2025-02-05,A,X,Nam,Web,3,1500,900,20",
        "2024-12-15,A,X,Bắc,Web,1,400,300,0");

    /// <summary>Lần upload sau của <see cref="KpiCsv"/>: cùng tiêu đề nên Worker tự import.</summary>
    public static byte[] KpiCsvV2() => Csv(KpiHeader, "2025-01-15,A,X,Bắc,Web,1,700,0,0");

    public static object KpiMapping() => new
    {
        culture = "vi-VN",
        dateFormat = (string?)null,
        columns = KpiHeader.Split(',').ToDictionary(c => c, c => c),
        extraColumns = Array.Empty<string>()
    };

    public static byte[] Xlsx(Action<IXLWorksheet> fill)
    {
        using var workbook = new XLWorkbook();
        fill(workbook.AddWorksheet("Doanh số"));
        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return stream.ToArray();
    }
}
