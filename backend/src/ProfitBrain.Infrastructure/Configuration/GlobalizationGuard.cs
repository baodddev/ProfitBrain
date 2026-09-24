using System.Globalization;

namespace ProfitBrain.Infrastructure.Configuration;

/// <summary>
/// Dừng host ngay khi khởi động nếu runtime không có ICU (globalization-invariant, vd. image .NET "chiseled" thường).
/// Không có ICU thì CultureInfo("vi-VN") ném lỗi và mọi lần parse ngày/số của dataset đều thất bại.
/// </summary>
public static class GlobalizationGuard
{
    public const string RequiredCulture = "vi-VN";

    public static void EnsureCulturesAvailable()
    {
        try
        {
            CultureInfo.GetCultureInfo(RequiredCulture, predefinedOnly: true);
        }
        catch (CultureNotFoundException e)
        {
            throw new InvalidOperationException(
                $"Runtime không có dữ liệu culture '{RequiredCulture}' (thiếu ICU / đang chạy globalization-invariant). " +
                "Dùng image mcr.microsoft.com/dotnet/aspnet:9.0-noble-chiseled-extra hoặc cài ICU.", e);
        }
    }
}
