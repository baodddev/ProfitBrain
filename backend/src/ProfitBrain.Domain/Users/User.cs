using Microsoft.AspNetCore.Identity;
using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Users;

public enum UserStatus : short
{
    Active = 0,
    Locked = 1,
    Invited = 2
}

/// <summary>Người dùng doanh nghiệp (bảng <c>asp_net_users</c>).</summary>
public class User : IdentityUser<Guid>, ITenantOwned
{
    public Guid TenantId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public UserStatus Status { get; set; } = UserStatus.Active;
    public DateTimeOffset CreatedAt { get; set; }
}
