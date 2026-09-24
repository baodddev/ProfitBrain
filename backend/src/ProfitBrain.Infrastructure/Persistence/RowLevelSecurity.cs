namespace ProfitBrain.Infrastructure.Persistence;

/// <summary>SQL bật RLS theo tenant cho bảng dữ liệu kinh doanh (dùng trong migration).</summary>
internal static class RowLevelSecurity
{
    public const string SettingName = "app.tenant_id";

    // NULLIF: sau DISCARD ALL biến phiên trả về chuỗi rỗng chứ không phải NULL; ép '' sang uuid sẽ lỗi.
    private const string TenantPredicate = $"tenant_id = NULLIF(current_setting('{SettingName}', true), '')::uuid";

    public static string Enable(string table) => $"""
        ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE {table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY tenant_isolation ON {table} USING ({TenantPredicate}) WITH CHECK ({TenantPredicate});
        """;

    public static string Disable(string table) => $"""
        DROP POLICY IF EXISTS tenant_isolation ON {table};
        ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY;
        ALTER TABLE {table} DISABLE ROW LEVEL SECURITY;
        """;
}
