using Npgsql;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>
/// Lớp L3–L5 của spec agent-integration mục 4: role profitbrain_agent chỉ đọc, RLS theo tenant,
/// không gọi được set_config. Mỗi test kết nối như agent: BEGIN; SET LOCAL app.tenant_id; SELECT.
/// </summary>
public class AgentRoleTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);

    [DockerFact]
    public async Task Agent_sees_only_scoped_tenant()
    {
        var (datasetId, _) = await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping());
        const string count = "SELECT count(*) FROM current_sales WHERE dataset_id = @id";

        (await AsAgentAsync(ApiFactory.TenantA, c => ScalarAsync<long>(c, count, datasetId))).Should().Be(4);
        (await AsAgentAsync(ApiFactory.TenantB, c => ScalarAsync<long>(c, count, datasetId))).Should().Be(0);
        (await AsAgentAsync(null, c => ScalarAsync<long>(c, count, datasetId))).Should().Be(0, "chưa SET LOCAL tenant");
    }

    [DockerFact]
    public async Task Agent_cannot_call_set_config()
    {
        var act = () => AsAgentAsync(ApiFactory.TenantB, c => ScalarAsync<string>(c,
            "SELECT set_config('app.tenant_id', @id::text, true)", ApiFactory.TenantA));

        (await act.Should().ThrowAsync<PostgresException>()).Which.SqlState.Should().Be("42501");
    }

    [DockerFact]
    public async Task Agent_cannot_write()
    {
        (await AsAgentAsync(null, c => ScalarAsync<string>(c, "SHOW default_transaction_read_only"))).Should().Be("on");

        var act = () => AsAgentAsync(ApiFactory.TenantA, c => ScalarAsync<int>(c, """
            INSERT INTO fact_sales (tenant_id, dataset_version_id, txn_date, revenue)
            VALUES (@id, gen_random_uuid(), DATE '2025-01-01', 1) RETURNING 1
            """, ApiFactory.TenantA));

        // Cả read-only (25006) lẫn thiếu quyền INSERT (42501) đều chặn; thứ tự kiểm tra là chi tiết của Postgres.
        (await act.Should().ThrowAsync<PostgresException>()).Which.SqlState.Should().BeOneOf("25006", "42501");
    }

    [DockerFact]
    public async Task Agent_cannot_read_other_tables()
    {
        var act = () => AsAgentAsync(ApiFactory.TenantA, c => ScalarAsync<int>(c, "SELECT 1 FROM asp_net_users LIMIT 1"));

        (await act.Should().ThrowAsync<PostgresException>()).Which.SqlState.Should().Be("42501");
    }

    [DockerFact]
    public async Task Agent_role_has_safe_attributes()
    {
        (await AsAgentAsync(null, c => ScalarAsync<bool>(c,
            "SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user"))).Should().BeFalse();
        (await AsAgentAsync(null, c => ScalarAsync<string>(c, "SHOW statement_timeout"))).Should().Be("10s");
        (await AsAgentAsync(null, c => ScalarAsync<string>(c, "SHOW idle_in_transaction_session_timeout"))).Should().Be("15s");
    }

    [DockerFact]
    public async Task Migrator_is_idempotent_and_app_role_keeps_set_config()
    {
        await DatabaseMigrator.MigrateAsync(factory.AdminConnectionString, factory.AppConnectionString,
            factory.AgentConnectionString);

        await using var app = new NpgsqlConnection(factory.AppConnectionString);
        await app.OpenAsync();
        (await ScalarAsync<string>(app, "SELECT set_config('app.tenant_id', @id::text, false)", ApiFactory.TenantA))
            .Should().Be(ApiFactory.TenantA.ToString());
    }

    private async Task<T> AsAgentAsync<T>(Guid? tenant, Func<NpgsqlConnection, Task<T>> query)
    {
        await using var connection = new NpgsqlConnection(factory.AgentConnectionString);
        await connection.OpenAsync();
        await using var tx = await connection.BeginTransactionAsync();
        if (tenant is not null)
        {
            // Giống agent: SET LOCAL (lệnh, không phải hàm) với uuid đã validate.
            await using var set = new NpgsqlCommand($"SET LOCAL app.tenant_id = '{tenant.Value}'", connection, tx);
            await set.ExecuteNonQueryAsync();
        }
        return await query(connection);
    }

    private static async Task<T> ScalarAsync<T>(NpgsqlConnection connection, string sql, Guid? id = null)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        if (id is not null)
            command.Parameters.AddWithValue("id", id.Value);
        return (T)(await command.ExecuteScalarAsync())!;
    }
}
