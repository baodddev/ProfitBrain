using Microsoft.EntityFrameworkCore;
using Npgsql;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.Infrastructure.Persistence;

/// <summary>
/// Migrate bằng role owner rồi tạo/cập nhật role ứng dụng (không phải superuser) để RLS có hiệu lực.
/// Chỉ dùng ở Development và test; production chạy EF bundle bằng role owner, role app do DBA tạo.
/// </summary>
public static class DatabaseMigrator
{
    public static async Task MigrateAsync(string adminConnectionString, string appConnectionString,
        CancellationToken cancellationToken = default)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        DependencyInjection.ConfigureDbContext(options, adminConnectionString);
        await using (var db = new AppDbContext(options.Options, new SystemTenantContext()))
            await db.Database.MigrateAsync(cancellationToken);

        await EnsureAppRoleAsync(adminConnectionString, appConnectionString, cancellationToken);
    }

    private static async Task EnsureAppRoleAsync(string adminConnectionString, string appConnectionString,
        CancellationToken ct)
    {
        var admin = new NpgsqlConnectionStringBuilder(adminConnectionString);
        var app = new NpgsqlConnectionStringBuilder(appConnectionString);
        if (string.Equals(admin.Username, app.Username, StringComparison.Ordinal))
            return; // cấu hình cũ dùng chung một role: không tách
        if (string.IsNullOrEmpty(app.Username) || string.IsNullOrEmpty(app.Password))
            throw new InvalidOperationException("ConnectionStrings:Postgres phải có Username và Password của role ứng dụng.");

        await using var connection = new NpgsqlConnection(adminConnectionString);
        await connection.OpenAsync(ct);

        var exists = (bool)(await ScalarAsync(connection,
            "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = @name)", app.Username, null, ct))!;
        var verb = exists ? "ALTER" : "CREATE";
        var roleSql = (string)(await ScalarAsync(connection,
            $"SELECT format('{verb} ROLE %I WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L', @name, @password)",
            app.Username, app.Password, ct))!;
        await ExecuteAsync(connection, roleSql, ct);

        var grantSql = (string)(await ScalarAsync(connection, """
            SELECT format(
              'GRANT CONNECT, TEMPORARY ON DATABASE %1$I TO %2$I;
               GRANT USAGE ON SCHEMA public TO %2$I;
               GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %2$I;
               GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %2$I;
               ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %2$I;
               ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %2$I;',
              current_database(), @name)
            """, app.Username, null, ct))!;
        await ExecuteAsync(connection, grantSql, ct);
    }

    private static async Task<object?> ScalarAsync(NpgsqlConnection connection, string sql, string name, string? password,
        CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddWithValue("name", name);
        if (password is not null)
            command.Parameters.AddWithValue("password", password);
        return await command.ExecuteScalarAsync(ct);
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(ct);
    }
}
