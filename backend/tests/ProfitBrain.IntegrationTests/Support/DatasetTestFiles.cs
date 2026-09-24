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

    public static byte[] Xlsx(Action<IXLWorksheet> fill)
    {
        using var workbook = new XLWorkbook();
        fill(workbook.AddWorksheet("Doanh số"));
        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return stream.ToArray();
    }
}
