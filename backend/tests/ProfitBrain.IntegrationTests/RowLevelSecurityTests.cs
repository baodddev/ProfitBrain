using Npgsql;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>RLS là lớp phòng thủ thứ hai: kể cả truy vấn SQL thô bằng role ứng dụng cũng không thấy dữ liệu tenant khác.</summary>
public class RowLevelSecurityTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [DockerFact]
    public async Task App_role_only_sees_rows_of_tenant_in_session()
    {
        var datasetId = Guid.NewGuid();
        await using (var admin = new NpgsqlConnection(factory.AdminConnectionString))
        {
            await admin.OpenAsync();
            await using var insert = new NpgsqlCommand("""
                INSERT INTO datasets (id, tenant_id, name, source_type, created_by, created_at, updated_at)
                VALUES (@id, @tenant, @name, 'Upload', @tenant, now(), now())
                """, admin);
            insert.Parameters.AddWithValue("id", datasetId);
            insert.Parameters.AddWithValue("tenant", ApiFactory.TenantA);
            insert.Parameters.AddWithValue("name", $"rls-{datasetId:N}");
            await insert.ExecuteNonQueryAsync();
        }

        (await CountAsync(tenant: null, datasetId)).Should().Be(0, "chưa đặt tenant thì không thấy gì");
        (await CountAsync(ApiFactory.TenantB, datasetId)).Should().Be(0);
        (await CountAsync(ApiFactory.TenantA, datasetId)).Should().Be(1);
    }

    [DockerFact]
    public async Task App_role_cannot_insert_rows_for_another_tenant()
    {
        await using var connection = await OpenAppConnectionAsync(ApiFactory.TenantB);
        await using var insert = new NpgsqlCommand("""
            INSERT INTO datasets (id, tenant_id, name, source_type, created_by, created_at, updated_at)
            VALUES (gen_random_uuid(), @tenant, 'spoof', 'Upload', @tenant, now(), now())
            """, connection);
        insert.Parameters.AddWithValue("tenant", ApiFactory.TenantA);

        var act = () => insert.ExecuteNonQueryAsync();

        (await act.Should().ThrowAsync<PostgresException>()).Which.SqlState.Should().Be("42501");
    }

    [DockerFact]
    public async Task App_role_is_not_superuser()
    {
        await using var connection = await OpenAppConnectionAsync(null);
        await using var command = new NpgsqlCommand(
            "SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user", connection);

        ((bool)(await command.ExecuteScalarAsync())!).Should().BeFalse();
    }

    private async Task<long> CountAsync(Guid? tenant, Guid datasetId)
    {
        await using var connection = await OpenAppConnectionAsync(tenant);
        await using var command = new NpgsqlCommand("SELECT count(*) FROM datasets WHERE id = @id", connection);
        command.Parameters.AddWithValue("id", datasetId);
        return (long)(await command.ExecuteScalarAsync())!;
    }

    private async Task<NpgsqlConnection> OpenAppConnectionAsync(Guid? tenant)
    {
        var connection = new NpgsqlConnection(factory.AppConnectionString);
        await connection.OpenAsync();
        if (tenant is not null)
        {
            await using var set = new NpgsqlCommand("SELECT set_config('app.tenant_id', @t, false)", connection);
            set.Parameters.AddWithValue("t", tenant.Value.ToString());
            await set.ExecuteNonQueryAsync();
        }
        return connection;
    }
}
