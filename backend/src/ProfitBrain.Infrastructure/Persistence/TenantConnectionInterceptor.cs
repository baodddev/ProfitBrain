using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Persistence;

/// <summary>
/// Đặt biến phiên <c>app.tenant_id</c> mỗi khi mở connection để policy RLS lọc theo tenant (lớp phòng thủ thứ hai
/// sau Global Query Filter). Npgsql reset trạng thái phiên khi trả connection về pool nên giá trị không rò sang request khác.
/// </summary>
internal sealed class TenantConnectionInterceptor(ITenantContext tenant) : DbConnectionInterceptor
{
    public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData eventData) =>
        ApplyAsync(connection, CancellationToken.None).GetAwaiter().GetResult();

    public override Task ConnectionOpenedAsync(DbConnection connection, ConnectionEndEventData eventData,
        CancellationToken cancellationToken = default) => ApplyAsync(connection, cancellationToken);

    /// <summary>Gọi lại khi tenant được xác định sau lúc connection đã mở (vd. consumer của Worker).</summary>
    public async Task ApplyAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        if (!tenant.IsFilterEnabled || tenant.TenantId is not { } tenantId)
            return;

        await using var command = connection.CreateCommand();
        command.CommandText = $"SELECT set_config('{RowLevelSecurity.SettingName}', @tenant, false)";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "tenant";
        parameter.Value = tenantId.ToString();
        command.Parameters.Add(parameter);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }
}
