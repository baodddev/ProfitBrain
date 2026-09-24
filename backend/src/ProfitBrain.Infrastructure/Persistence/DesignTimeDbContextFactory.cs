using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using ProfitBrain.Infrastructure.Configuration;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.Infrastructure.Persistence;

/// <summary>Dùng cho <c>dotnet ef migrations ...</c>; không cần khởi động host.</summary>
internal sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        DotEnv.Load();

        // "migrations add" / "has-pending-model-changes" không kết nối DB nên fallback không cần mật khẩu;
        // "database update" cần ConnectionStrings__Postgres trong .env hoặc biến môi trường.
        // Migration chạy bằng role owner; role ứng dụng không có quyền DDL.
        var connectionString = Environment.GetEnvironmentVariable("ConnectionStrings__PostgresAdmin")
            ?? Environment.GetEnvironmentVariable("ConnectionStrings__Postgres")
            ?? "Host=localhost;Port=5432;Database=profitbrain";

        var options = new DbContextOptionsBuilder<AppDbContext>();
        DependencyInjection.ConfigureDbContext(options, connectionString);
        return new AppDbContext(options.Options, new SystemTenantContext());
    }
}
