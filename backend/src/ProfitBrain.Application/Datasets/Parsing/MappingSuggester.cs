using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>
/// Gợi ý mapping theo tên cột (đã chuẩn hóa) và bộ từ đồng nghĩa Việt/Anh.
/// Khớp chính xác trước, sau đó khớp "chứa" với từ ≥ 4 ký tự. Không đoán được thì bỏ trống.
/// </summary>
public static class MappingSuggester
{
    private static readonly (string Field, string[] Synonyms)[] Synonyms =
    [
        (DatasetFields.TxnDate, ["ngay", "ngaygiaodich", "ngayban", "ngaychungtu", "ngayhoadon", "date", "txndate",
            "transactiondate", "orderdate", "saledate"]),
        (DatasetFields.Revenue, ["doanhthu", "doanhso", "thanhtien", "tongtien", "revenue", "sales", "salesamount",
            "amount", "totalamount"]),
        (DatasetFields.ProductCode, ["masanpham", "masp", "mahang", "mavattu", "sku", "productcode", "productid", "itemcode"]),
        (DatasetFields.ProductName, ["tensanpham", "tensp", "tenhang", "sanpham", "product", "productname", "itemname"]),
        (DatasetFields.Category, ["danhmuc", "nhomhang", "loaihang", "nganhhang", "category", "productcategory"]),
        (DatasetFields.Region, ["khuvuc", "vung", "tinhthanh", "chinhanh", "region", "area", "province", "city"]),
        (DatasetFields.Channel, ["kenh", "kenhban", "kenhbanhang", "channel", "saleschannel"]),
        (DatasetFields.CustomerSegment, ["phankhuc", "phankhuckhachhang", "nhomkhachhang", "loaikhachhang", "segment",
            "customersegment"]),
        (DatasetFields.Quantity, ["soluong", "sl", "quantity", "qty", "units"]),
        (DatasetFields.Cost, ["giavon", "chiphi", "cost", "cogs", "costofgoods"]),
        (DatasetFields.Discount, ["chietkhau", "giamgia", "khuyenmai", "discount"])
    ];

    private const int MinContainsLength = 4;

    /// <returns>Trường chuẩn → tên cột trong file.</returns>
    public static IReadOnlyDictionary<string, string> Suggest(IReadOnlyList<string> headers)
    {
        var candidates = headers
            .Select(h => (Header: h, Key: TextNormalizer.Normalize(h)))
            .Where(h => h.Key.Length > 0)
            .ToList();
        var result = new Dictionary<string, string>();
        var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        void Pick(Func<string, string[], bool> matches)
        {
            foreach (var (field, synonyms) in Synonyms)
            {
                if (result.ContainsKey(field))
                    continue;
                var match = candidates.FirstOrDefault(c => !used.Contains(c.Header) && matches(c.Key, synonyms));
                if (match.Header is null)
                    continue;
                result[field] = match.Header;
                used.Add(match.Header);
            }
        }

        Pick((key, synonyms) => synonyms.Contains(key));
        Pick((key, synonyms) => synonyms.Any(s => s.Length >= MinContainsLength && key.Contains(s)));
        return result;
    }
}
