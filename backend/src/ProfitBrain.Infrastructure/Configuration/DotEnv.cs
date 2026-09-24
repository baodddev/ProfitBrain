namespace ProfitBrain.Infrastructure.Configuration;

/// <summary>
/// Nạp secret từ file <c>backend/.env</c> vào biến môi trường cho máy dev.
/// Tên biến theo quy ước cấu hình .NET: <c>ConnectionStrings__Postgres</c>, <c>Clients__Worker__Secret</c>...
/// </summary>
public static class DotEnv
{
    /// <summary>
    /// Chỉ chạy khi biến môi trường ASPNETCORE_ENVIRONMENT / DOTNET_ENVIRONMENT = Development
    /// (launch profile đặt sẵn). Không ghi đè biến đã có, nên production/container và test
    /// (WebApplicationFactory) vẫn dùng cấu hình của riêng chúng.
    /// </summary>
    public static void LoadForDevelopment()
    {
        var environment = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT")
            ?? Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT");

        if (string.Equals(environment, "Development", StringComparison.OrdinalIgnoreCase))
            Load();
    }

    /// <summary>Tìm .env từ thư mục hiện tại ngược lên các thư mục cha; bỏ qua nếu không có.</summary>
    public static void Load() => DotNetEnv.Env.NoClobber().TraversePath().Load();
}
