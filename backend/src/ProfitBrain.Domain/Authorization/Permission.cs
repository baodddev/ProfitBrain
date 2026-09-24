namespace ProfitBrain.Domain.Authorization;

public class Permission
{
    private Permission() { }

    public Permission(short id, string code, string description)
    {
        Id = id;
        Code = code;
        Description = description;
    }

    public short Id { get; private set; }
    public string Code { get; private set; } = null!;
    public string Description { get; private set; } = null!;
}

public class RolePermission
{
    private RolePermission() { }

    public RolePermission(Guid roleId, short permissionId)
    {
        RoleId = roleId;
        PermissionId = permissionId;
    }

    public Guid RoleId { get; private set; }
    public short PermissionId { get; private set; }
}
