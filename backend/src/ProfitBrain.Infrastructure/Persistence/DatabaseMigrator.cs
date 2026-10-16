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
        string? agentConnectionString = null, CancellationToken cancellationToken = default)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        DependencyInjection.ConfigureDbContext(options, adminConnectionString);
        await using (var db = new AppDbContext(options.Options, new SystemTenantContext()))
            await db.Database.MigrateAsync(cancellationToken);

        await EnsureAppRoleAsync(adminConnectionString, appConnectionString, cancellationToken);
        if (!string.IsNullOrWhiteSpace(agentConnectionString))
            await EnsureAgentRoleAsync(adminConnectionString, appConnectionString, agentConnectionString, cancellationToken);
    }

    /// <summary>Chạy Persistence/Sql/agent-role.sql (cùng file DBA chạy bằng psql ở production).</summary>
    private static async Task EnsureAgentRoleAsync(string adminConnectionString, string appConnectionString,
        string agentConnectionString, CancellationToken ct)
    {
        var admin = new NpgsqlConnectionStringBuilder(adminConnectionString);
        var app = new NpgsqlConnectionStringBuilder(appConnectionString);
        var agent = new NpgsqlConnectionStringBuilder(agentConnectionString);
        if (string.IsNullOrEmpty(agent.Username) || string.IsNullOrEmpty(agent.Password))
            throw new InvalidOperationException("ConnectionStrings:PostgresAgent phải có Username và Password của role agent.");
        // Không được biến role đang dùng (owner/app) thành role chỉ đọc.
        if (agent.Username == admin.Username || agent.Username == app.Username)
            throw new InvalidOperationException("Role agent phải khác role owner và role ứng dụng.");

        await using var stream = typeof(DatabaseMigrator).Assembly.GetManifestResourceStream("agent-role.sql")
            ?? throw new InvalidOperationException("Thiếu embedded resource agent-role.sql.");
        using var reader = new StreamReader(stream);
        var sql = (await reader.ReadToEndAsync(ct))
            .Replace(":'agent_user'", Literal(agent.Username))
            .Replace(":'agent_password'", Literal(agent.Password))
            .Replace(":'app_user'", Literal(app.Username!));

        await using var connection = new NpgsqlConnection(adminConnectionString);
        await connection.OpenAsync(ct);
        await ExecuteAsync(connection, sql, ct);
    }

    // standard_conforming_strings = on (mặc định từ Postgres 9.1) nên chỉ cần nhân đôi dấu nháy.
    private static string Literal(string value) => $"'{value.Replace("'", "''")}'";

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
