using Microsoft.AspNetCore.Identity;

namespace ProfitBrain.Domain.Users;

/// <summary>
/// Vai trò. <see cref="TenantId"/> = null là role hệ thống (Admin/Analyst/Viewer),
/// ngược lại là role tùy chỉnh của tenant.
/// </summary>
public class Role : IdentityRole<Guid>
{
    public Guid? TenantId { get; set; }
    public string? Description { get; set; }

    public bool IsSystem => TenantId is null;
}
