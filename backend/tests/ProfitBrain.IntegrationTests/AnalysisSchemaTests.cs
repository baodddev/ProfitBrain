using Microsoft.EntityFrameworkCore;
using Npgsql;
using ProfitBrain.Domain.Analysis;
using ProfitBrain.Infrastructure;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.Infrastructure.Tenancy;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>Bảng analysis_*: RLS theo tenant, mỗi phiên tối đa một câu trả lời đang stream.</summary>
public class AnalysisSchemaTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [DockerFact]
    public async Task Rls_hides_other_tenant_sessions_and_messages()
    {
        var session = await SeedSessionAsync();
        await using (var db = AdminDb())
        {
            db.AnalysisMessages.Add(AnalysisMessage.User(ApiFactory.TenantA, session.Id, "hỏi", DateTimeOffset.UtcNow));
            await db.SaveChangesAsync();
        }

        (await CountAsync(ApiFactory.TenantA, "analysis_sessions", session.Id)).Should().Be(1);
        (await CountAsync(ApiFactory.TenantA, "analysis_messages", session.Id)).Should().Be(1);
        (await CountAsync(ApiFactory.TenantB, "analysis_sessions", session.Id)).Should().Be(0);
        (await CountAsync(ApiFactory.TenantB, "analysis_messages", session.Id)).Should().Be(0);
    }

    [DockerFact]
    public async Task Only_one_streaming_message_per_session()
    {
        var session = await SeedSessionAsync();
        var now = DateTimeOffset.UtcNow;

        await using (var db = AdminDb())
        {
            var done = AnalysisMessage.AssistantPending(ApiFactory.TenantA, session.Id, now);
            done.Complete("a", "{}", 0, 0, 0, now);
            db.AnalysisMessages.AddRange(done, AnalysisMessage.AssistantPending(ApiFactory.TenantA, session.Id, now));
            await db.SaveChangesAsync();
        }

        await using var second = AdminDb();
        second.AnalysisMessages.Add(AnalysisMessage.AssistantPending(ApiFactory.TenantA, session.Id, now));
        var act = () => second.SaveChangesAsync();
        (await act.Should().ThrowAsync<DbUpdateException>())
            .Which.InnerException.Should().BeOfType<PostgresException>()
            .Which.SqlState.Should().Be(PostgresErrorCodes.UniqueViolation);
    }

    [DockerFact]
    public async Task Dataset_ids_round_trip_as_uuid_array()
    {
        var session = await SeedSessionAsync();

        await using var db = AdminDb();
        (await db.AnalysisSessions.SingleAsync(s => s.Id == session.Id)).DatasetIds.Should().Equal(session.DatasetIds);
        await using var connection = new NpgsqlConnection(factory.AdminConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(
            "SELECT pg_typeof(dataset_ids)::text FROM analysis_sessions WHERE id = @id", connection);
        command.Parameters.AddWithValue("id", session.Id);
        (await command.ExecuteScalarAsync()).Should().Be("uuid[]");
    }

    private async Task<AnalysisSession> SeedSessionAsync()
    {
        var session = new AnalysisSession(ApiFactory.TenantA, ApiFactory.AdminA, "Phiên thử", [Guid.NewGuid()],
            DateTimeOffset.UtcNow);
        await using var db = AdminDb();
        db.AnalysisSessions.Add(session);
        await db.SaveChangesAsync();
        return session;
    }

    /// <summary>Owner bỏ qua RLS; Global Query Filter tắt (SystemTenantContext) — chỉ dùng để seed.</summary>
    private AppDbContext AdminDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        DependencyInjection.ConfigureDbContext(options, factory.AdminConnectionString);
        return new AppDbContext(options.Options, new SystemTenantContext());
    }

    private async Task<long> CountAsync(Guid tenant, string table, Guid sessionId)
    {
        var column = table == "analysis_sessions" ? "id" : "session_id";
        await using var connection = new NpgsqlConnection(factory.AppConnectionString);
        await connection.OpenAsync();
        await using var set = new NpgsqlCommand("SELECT set_config('app.tenant_id', @t, false)", connection);
        set.Parameters.AddWithValue("t", tenant.ToString());
        await set.ExecuteNonQueryAsync();
        await using var command = new NpgsqlCommand($"SELECT count(*) FROM {table} WHERE {column} = @id", connection);
        command.Parameters.AddWithValue("id", sessionId);
        return (long)(await command.ExecuteScalarAsync())!;
    }
}
