namespace ProfitBrain.Domain.Authorization;

/// <summary>Danh mục permission của hệ thống (mục 10.6 trong thiết kế). Id cố định vì được seed vào DB.</summary>
public static class Permissions
{
    public const string TenantManage = "tenant.manage";
    public const string UserManage = "user.manage";
    public const string DatasetRead = "dataset.read";
    public const string DatasetWrite = "dataset.write";
    public const string KpiRead = "kpi.read";
    public const string KpiManage = "kpi.manage";
    public const string AnalysisUse = "analysis.use";
    public const string ReportRead = "report.read";
    public const string ReportExport = "report.export";
    public const string DashboardManage = "dashboard.manage";
    public const string AuditRead = "audit.read";

    public static readonly IReadOnlyList<Permission> All =
    [
        new(1, TenantManage, "Cấu hình tổ chức, quota"),
        new(2, UserManage, "Mời, khóa thành viên, gán vai trò"),
        new(3, DatasetRead, "Xem dataset"),
        new(4, DatasetWrite, "Upload, sửa schema, xóa dataset"),
        new(5, KpiRead, "Xem KPI"),
        new(6, KpiManage, "Tạo KPI, ngưỡng cảnh báo"),
        new(7, AnalysisUse, "Chat với AI Agent"),
        new(8, ReportRead, "Xem báo cáo"),
        new(9, ReportExport, "Xuất báo cáo"),
        new(10, DashboardManage, "Quản lý dashboard"),
        new(11, AuditRead, "Xem nhật ký audit")
    ];

    public static bool Exists(string code) => All.Any(p => p.Code == code);
}

/// <summary>Role hệ thống (tenant_id = null) với Id cố định.</summary>
public static class SystemRoles
{
    public const string Admin = "Admin";
    public const string Analyst = "Analyst";
    public const string Viewer = "Viewer";

    public static readonly Guid AdminId = Guid.Parse("0b7c3f1e-2d4a-4c9e-9a51-6f0d2a1b0001");
    public static readonly Guid AnalystId = Guid.Parse("0b7c3f1e-2d4a-4c9e-9a51-6f0d2a1b0002");
    public static readonly Guid ViewerId = Guid.Parse("0b7c3f1e-2d4a-4c9e-9a51-6f0d2a1b0003");

    public static readonly IReadOnlyDictionary<string, string[]> PermissionMatrix = new Dictionary<string, string[]>
    {
        [Admin] = Permissions.All.Select(p => p.Code).ToArray(),
        [Analyst] =
        [
            Permissions.DatasetRead, Permissions.DatasetWrite, Permissions.KpiRead, Permissions.KpiManage,
            Permissions.AnalysisUse, Permissions.ReportRead, Permissions.ReportExport, Permissions.DashboardManage
        ],
        [Viewer] =
        [
            Permissions.DatasetRead, Permissions.KpiRead, Permissions.AnalysisUse, Permissions.ReportRead
        ]
    };

    public static bool IsReservedName(string name) =>
        PermissionMatrix.Keys.Any(k => string.Equals(k, name.Trim(), StringComparison.OrdinalIgnoreCase));
}
