using Microsoft.EntityFrameworkCore;
using Npgsql;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Infrastructure;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.Infrastructure.Tenancy;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>View current_sales: chỉ version hiện hành của dataset chưa xóa, RLS vẫn áp dụng (security_invoker).</summary>
public class CurrentSalesViewTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);

    [DockerFact]
    public async Task View_returns_only_current_version_of_live_datasets()
    {
        var (datasetId, _) = await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping());
        await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsvV2(), DatasetTestFiles.KpiMapping(), datasetId);

        (await CountAsync(ApiFactory.TenantA, datasetId)).Should().Be(1, "chỉ version mới nhất");

        (await Admin.DeleteAsync($"/api/v1/datasets/{datasetId}")).EnsureSuccessStatusCode();
        (await CountAsync(ApiFactory.TenantA, datasetId)).Should().Be(0, "dataset đã xóa");
    }

    [DockerFact]
    public async Task View_respects_rls()
    {
        var (datasetId, _) = await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping());

        (await CountAsync(ApiFactory.TenantA, datasetId)).Should().Be(4);
        (await CountAsync(ApiFactory.TenantB, datasetId)).Should().Be(0);
        (await CountAsync(null, datasetId)).Should().Be(0);
    }

    [DockerFact]
    public async Task Ef_reads_view_with_tenant_filter()
    {
        var (datasetId, _) = await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping());

        (await RevenueViaEfAsync(ApiFactory.TenantA, datasetId)).Should().Be(3400m);
        (await RevenueViaEfAsync(ApiFactory.TenantB, datasetId)).Should().Be(0m, "Global Query Filter lọc tenant");
    }

    /// <summary>Kết nối owner (bỏ qua RLS) để chỉ kiểm tra lớp Global Query Filter của EF.</summary>
    private async Task<decimal> RevenueViaEfAsync(Guid tenant, Guid datasetId)
    {
        var tenantContext = new MessageTenantContext();
        tenantContext.Set(tenant);
        var options = new DbContextOptionsBuilder<AppDbContext>();
        DependencyInjection.ConfigureDbContext(options, factory.AdminConnectionString);
        await using var db = new AppDbContext(options.Options, tenantContext);
        return await db.CurrentSales.Where(c => c.DatasetId == datasetId).SumAsync(c => c.Revenue);
    }

    private async Task<long> CountAsync(Guid? tenant, Guid datasetId)
    {
        await using var connection = new NpgsqlConnection(factory.AppConnectionString);
        await connection.OpenAsync();
        if (tenant is not null)
        {
            await using var set = new NpgsqlCommand("SELECT set_config('app.tenant_id', @t, false)", connection);
            set.Parameters.AddWithValue("t", tenant.Value.ToString());
            await set.ExecuteNonQueryAsync();
        }
        await using var command = new NpgsqlCommand("SELECT count(*) FROM current_sales WHERE dataset_id = @id", connection);
        command.Parameters.AddWithValue("id", datasetId);
        return (long)(await command.ExecuteScalarAsync())!;
    }
}
