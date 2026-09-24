using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Users;

namespace ProfitBrain.Application.Roles;

public sealed record PermissionDto(string Code, string Description);

public sealed record RoleDto(Guid Id, string Name, string? Description, bool IsSystem, IReadOnlyList<string> Permissions);

public sealed record ListPermissionsQuery : IRequest<IReadOnlyList<PermissionDto>>;

internal sealed class ListPermissionsHandler(IApplicationDbContext db)
    : IRequestHandler<ListPermissionsQuery, IReadOnlyList<PermissionDto>>
{
    public async Task<IReadOnlyList<PermissionDto>> Handle(ListPermissionsQuery request, CancellationToken cancellationToken) =>
        await db.Permissions.AsNoTracking()
            .OrderBy(p => p.Id)
            .Select(p => new PermissionDto(p.Code, p.Description))
            .ToListAsync(cancellationToken);
}

public sealed record ListRolesQuery : IRequest<IReadOnlyList<RoleDto>>;

internal sealed class ListRolesHandler(IApplicationDbContext db) : IRequestHandler<ListRolesQuery, IReadOnlyList<RoleDto>>
{
    public async Task<IReadOnlyList<RoleDto>> Handle(ListRolesQuery request, CancellationToken cancellationToken) =>
        await db.Roles.AsNoTracking()
            .OrderBy(r => r.TenantId != null).ThenBy(r => r.Name)
            .Select(RoleQueries.ToDto(db))
            .ToListAsync(cancellationToken);
}

public sealed record GetRoleQuery(Guid Id) : IRequest<RoleDto>;

internal sealed class GetRoleHandler(IApplicationDbContext db) : IRequestHandler<GetRoleQuery, RoleDto>
{
    public async Task<RoleDto> Handle(GetRoleQuery request, CancellationToken cancellationToken) =>
        await db.Roles.AsNoTracking()
            .Where(r => r.Id == request.Id)
            .Select(RoleQueries.ToDto(db))
            .FirstOrDefaultAsync(cancellationToken)
        ?? throw new NotFoundException("vai trò", request.Id);
}

public sealed record CreateRoleCommand(string Name, string? Description, IReadOnlyList<string> Permissions) : IRequest<RoleDto>;

public sealed record UpdateRoleCommand(Guid Id, string Name, string? Description, IReadOnlyList<string> Permissions)
    : IRequest<RoleDto>;

internal static class RoleRules
{
    public static void Apply<T>(AbstractValidator<T> v, Func<T, string> name, Func<T, string?> description,
        Func<T, IReadOnlyList<string>> permissions)
    {
        v.RuleFor(x => name(x)).NotEmpty().WithMessage("Tên vai trò không được để trống")
            .Length(2, 100)
            .Must(n => n is null || !SystemRoles.IsReservedName(n)).WithMessage("Tên vai trò trùng với vai trò hệ thống")
            .OverridePropertyName("name");
        v.RuleFor(x => description(x)).MaximumLength(300).OverridePropertyName("description");
        v.RuleFor(x => permissions(x)).NotNull().OverridePropertyName("permissions");
        v.RuleForEach(x => permissions(x)).Must(Permissions.Exists).WithMessage("Permission '{PropertyValue}' không tồn tại")
            .OverridePropertyName("permissions");
    }
}

internal sealed class CreateRoleValidator : AbstractValidator<CreateRoleCommand>
{
    public CreateRoleValidator() => RoleRules.Apply(this, x => x.Name, x => x.Description, x => x.Permissions);
}

internal sealed class UpdateRoleValidator : AbstractValidator<UpdateRoleCommand>
{
    public UpdateRoleValidator() => RoleRules.Apply(this, x => x.Name, x => x.Description, x => x.Permissions);
}

internal sealed class CreateRoleHandler(IApplicationDbContext db, ICurrentUser currentUser, ISender sender)
    : IRequestHandler<CreateRoleCommand, RoleDto>
{
    public async Task<RoleDto> Handle(CreateRoleCommand request, CancellationToken cancellationToken)
    {
        var name = request.Name.Trim();
        var normalized = name.ToUpperInvariant();

        if (await db.Roles.AnyAsync(r => r.NormalizedName == normalized, cancellationToken))
            throw new ConflictException($"Vai trò '{name}' đã tồn tại.");

        var role = new Role
        {
            Id = Guid.NewGuid(),
            TenantId = currentUser.TenantId,
            Name = name,
            NormalizedName = normalized,
            Description = request.Description?.Trim(),
            ConcurrencyStamp = Guid.NewGuid().ToString()
        };
        db.Roles.Add(role);
        await RoleQueries.ReplacePermissionsAsync(db, role.Id, request.Permissions, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        return await sender.Send(new GetRoleQuery(role.Id), cancellationToken);
    }
}

internal sealed class UpdateRoleHandler(
    IApplicationDbContext db, ICurrentUser currentUser, IPermissionService permissionService, ISender sender)
    : IRequestHandler<UpdateRoleCommand, RoleDto>
{
    public async Task<RoleDto> Handle(UpdateRoleCommand request, CancellationToken cancellationToken)
    {
        var role = await db.Roles.FirstOrDefaultAsync(r => r.Id == request.Id, cancellationToken)
            ?? throw new NotFoundException("vai trò", request.Id);

        if (role.IsSystem)
            throw new ForbiddenAccessException("Không thể sửa vai trò hệ thống.");

        var name = request.Name.Trim();
        var normalized = name.ToUpperInvariant();
        if (await db.Roles.AnyAsync(r => r.Id != role.Id && r.NormalizedName == normalized, cancellationToken))
            throw new ConflictException($"Vai trò '{name}' đã tồn tại.");

        var oldName = role.Name!;
        role.Name = name;
        role.NormalizedName = normalized;
        role.Description = request.Description?.Trim();
        role.ConcurrencyStamp = Guid.NewGuid().ToString();

        await RoleQueries.ReplacePermissionsAsync(db, role.Id, request.Permissions, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        await permissionService.InvalidateRoleAsync(currentUser.TenantId, oldName, cancellationToken);
        await permissionService.InvalidateRoleAsync(currentUser.TenantId, name, cancellationToken);

        return await sender.Send(new GetRoleQuery(role.Id), cancellationToken);
    }
}

internal static class RoleQueries
{
    public static System.Linq.Expressions.Expression<Func<Role, RoleDto>> ToDto(IApplicationDbContext db) =>
        r => new RoleDto(
            r.Id,
            r.Name!,
            r.Description,
            r.TenantId == null,
            db.RolePermissions.Where(rp => rp.RoleId == r.Id)
                .Join(db.Permissions, rp => rp.PermissionId, p => p.Id, (rp, p) => p.Code)
                .OrderBy(c => c)
                .ToList());

    public static async Task ReplacePermissionsAsync(IApplicationDbContext db, Guid roleId, IEnumerable<string> codes,
        CancellationToken cancellationToken)
    {
        var distinct = codes.Distinct().ToList();
        var permissionIds = await db.Permissions
            .Where(p => distinct.Contains(p.Code))
            .Select(p => p.Id)
            .ToListAsync(cancellationToken);

        var existing = await db.RolePermissions.Where(rp => rp.RoleId == roleId).ToListAsync(cancellationToken);
        db.RolePermissions.RemoveRange(existing.Where(rp => !permissionIds.Contains(rp.PermissionId)));
        db.RolePermissions.AddRange(permissionIds
            .Where(id => existing.All(rp => rp.PermissionId != id))
            .Select(id => new RolePermission(roleId, id)));
    }
}
