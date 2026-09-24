using System.Net;
using FluentValidation;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Common.Models;
using ProfitBrain.Application.Common.Security;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Users;

namespace ProfitBrain.Application.Users;

public sealed record UserDto(
    Guid Id,
    string Email,
    string FullName,
    UserStatus Status,
    IReadOnlyList<string> Roles,
    DateTimeOffset CreatedAt);

public sealed record ListUsersQuery(int Page = 1, int PageSize = 20, string? Search = null) : IRequest<PagedResult<UserDto>>;

internal sealed class ListUsersValidator : AbstractValidator<ListUsersQuery>
{
    public ListUsersValidator()
    {
        this.ApplyPagingRules(x => x.Page, x => x.PageSize);
        RuleFor(x => x.Search).MaximumLength(200);
    }
}

internal sealed class ListUsersHandler(IApplicationDbContext db) : IRequestHandler<ListUsersQuery, PagedResult<UserDto>>
{
    public Task<PagedResult<UserDto>> Handle(ListUsersQuery request, CancellationToken cancellationToken)
    {
        var query = db.Users.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToUpperInvariant();
            query = query.Where(u => u.NormalizedEmail!.Contains(term) || u.FullName.ToUpper().Contains(term));
        }

        return query
            .OrderBy(u => u.FullName).ThenBy(u => u.Email)
            .Select(u => new UserDto(
                u.Id,
                u.Email!,
                u.FullName,
                u.Status,
                db.UserRoles.Where(ur => ur.UserId == u.Id)
                    .Join(db.Roles, ur => ur.RoleId, r => r.Id, (ur, r) => r.Name!)
                    .ToList(),
                u.CreatedAt))
            .ToPagedResultAsync(request.Page, request.PageSize, cancellationToken);
    }
}

public sealed record InvitationDto(Guid Id, string Email, Guid RoleId, DateTimeOffset ExpiresAt);

public sealed record InviteUserCommand(string Email, Guid RoleId) : IRequest<InvitationDto>;

internal sealed class InviteUserValidator : AbstractValidator<InviteUserCommand>
{
    public InviteUserValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().WithMessage("Email không hợp lệ").MaximumLength(256);
        RuleFor(x => x.RoleId).NotEmpty();
    }
}

internal sealed class InviteUserHandler(
    IApplicationDbContext db,
    ICurrentUser currentUser,
    IEmailSender emailSender,
    IOptions<InvitationOptions> options,
    TimeProvider clock)
    : IRequestHandler<InviteUserCommand, InvitationDto>
{
    public async Task<InvitationDto> Handle(InviteUserCommand request, CancellationToken cancellationToken)
    {
        var role = await db.Roles.AsNoTracking().FirstOrDefaultAsync(r => r.Id == request.RoleId, cancellationToken)
            ?? throw new NotFoundException("vai trò", request.RoleId);
        UserGuards.EnsureCanGrant(currentUser, role);

        var email = request.Email.Trim();
        var normalized = email.ToUpperInvariant();

        // Email là duy nhất trên toàn hệ thống (một email thuộc đúng một tenant).
        if (await db.Users.IgnoreQueryFilters().AnyAsync(u => u.NormalizedEmail == normalized, cancellationToken))
            throw new ConflictException("Email này đã có tài khoản.");

        var token = OpaqueToken.Generate();
        var invitation = new Invitation(currentUser.TenantId, email, role.Id, OpaqueToken.Hash(token), currentUser.UserId,
            clock.GetUtcNow(), TimeSpan.FromHours(options.Value.LifetimeHours));

        db.Invitations.Add(invitation);
        await db.SaveChangesAsync(cancellationToken);

        var link = $"{options.Value.RegisterUrl}?token={Uri.EscapeDataString(token)}";
        await emailSender.SendAsync(email, "Lời mời tham gia ProfitBrain",
            $"""
             <p>Bạn được mời tham gia ProfitBrain với vai trò <b>{WebUtility.HtmlEncode(role.Name)}</b>.</p>
             <p><a href="{link}">Nhấn vào đây để tạo tài khoản</a> (link hết hạn sau {options.Value.LifetimeHours} giờ).</p>
             """,
            cancellationToken);

        return new InvitationDto(invitation.Id, invitation.Email, invitation.RoleId, invitation.ExpiresAt);
    }
}

public sealed record AssignUserRolesCommand(Guid UserId, IReadOnlyList<Guid> RoleIds) : IRequest;

internal sealed class AssignUserRolesValidator : AbstractValidator<AssignUserRolesCommand>
{
    public AssignUserRolesValidator()
    {
        RuleFor(x => x.RoleIds).NotEmpty().WithMessage("Phải chọn ít nhất một vai trò");
    }
}

internal sealed class AssignUserRolesHandler(
    IApplicationDbContext db,
    ICurrentUser currentUser,
    UserManager<User> userManager,
    ISessionService sessions)
    : IRequestHandler<AssignUserRolesCommand>
{
    public async Task Handle(AssignUserRolesCommand request, CancellationToken cancellationToken)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == request.UserId, cancellationToken)
            ?? throw new NotFoundException("người dùng", request.UserId);

        var roleIds = request.RoleIds.Distinct().ToList();
        var roles = await db.Roles.AsNoTracking().Where(r => roleIds.Contains(r.Id)).ToListAsync(cancellationToken);
        if (roles.Count != roleIds.Count)
            throw new ValidationException([new FluentValidation.Results.ValidationFailure("roleIds", "Có vai trò không tồn tại")]);

        var current = await db.UserRoles.Where(ur => ur.UserId == user.Id).ToListAsync(cancellationToken);
        var added = roles.Where(r => current.All(c => c.RoleId != r.Id)).ToList();
        foreach (var role in added)
            UserGuards.EnsureCanGrant(currentUser, role);

        var losesAdmin = current.Any(c => c.RoleId == SystemRoles.AdminId) && !roleIds.Contains(SystemRoles.AdminId);
        if (losesAdmin)
        {
            if (!currentUser.Roles.Contains(SystemRoles.Admin))
                throw new ForbiddenAccessException("Chỉ Admin mới được gỡ vai trò Admin.");
            await UserGuards.EnsureAnotherActiveAdminAsync(db, user.Id, cancellationToken);
        }

        db.UserRoles.RemoveRange(current.Where(c => !roleIds.Contains(c.RoleId)));
        db.UserRoles.AddRange(added.Select(r => new IdentityUserRole<Guid> { UserId = user.Id, RoleId = r.Id }));

        // Đổi role → đổi security stamp (lưu luôn thay đổi role) + thu hồi refresh token (mục 10.7).
        await userManager.UpdateSecurityStampAsync(user);
        await sessions.RevokeAllAsync(user.Id, cancellationToken);
    }
}

public sealed record SetUserStatusCommand(Guid UserId, UserStatus Status) : IRequest;

internal sealed class SetUserStatusValidator : AbstractValidator<SetUserStatusCommand>
{
    public SetUserStatusValidator()
    {
        RuleFor(x => x.Status).Must(s => s is UserStatus.Active or UserStatus.Locked)
            .WithMessage("Chỉ cho phép trạng thái Active hoặc Locked");
    }
}

internal sealed class SetUserStatusHandler(
    IApplicationDbContext db,
    ICurrentUser currentUser,
    UserManager<User> userManager,
    ISessionService sessions)
    : IRequestHandler<SetUserStatusCommand>
{
    public async Task Handle(SetUserStatusCommand request, CancellationToken cancellationToken)
    {
        if (request.UserId == currentUser.UserId)
            throw new ForbiddenAccessException("Không thể tự đổi trạng thái tài khoản của mình.");

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == request.UserId, cancellationToken)
            ?? throw new NotFoundException("người dùng", request.UserId);

        if (request.Status == UserStatus.Locked)
        {
            if (await db.UserRoles.AnyAsync(ur => ur.UserId == user.Id && ur.RoleId == SystemRoles.AdminId, cancellationToken))
                await UserGuards.EnsureAnotherActiveAdminAsync(db, user.Id, cancellationToken);

            user.Status = UserStatus.Locked;
            user.LockoutEnabled = true;
            user.LockoutEnd = DateTimeOffset.MaxValue;
            await userManager.UpdateSecurityStampAsync(user);
            await sessions.RevokeAllAsync(user.Id, cancellationToken);
        }
        else
        {
            user.Status = UserStatus.Active;
            user.LockoutEnd = null;
            user.AccessFailedCount = 0;
            await db.SaveChangesAsync(cancellationToken);
        }
    }
}

internal static class UserGuards
{
    /// <summary>Chặn leo thang đặc quyền: chỉ Admin mới cấp được vai trò Admin.</summary>
    public static void EnsureCanGrant(ICurrentUser currentUser, Role role)
    {
        if (role.Id == SystemRoles.AdminId && !currentUser.Roles.Contains(SystemRoles.Admin))
            throw new ForbiddenAccessException("Chỉ Admin mới được cấp vai trò Admin.");
    }

    /// <summary>Tenant luôn phải còn ít nhất một Admin đang hoạt động.</summary>
    public static async Task EnsureAnotherActiveAdminAsync(IApplicationDbContext db, Guid excludedUserId,
        CancellationToken cancellationToken)
    {
        var hasOther = await db.UserRoles
            .Where(ur => ur.RoleId == SystemRoles.AdminId && ur.UserId != excludedUserId)
            .Join(db.Users, ur => ur.UserId, u => u.Id, (ur, u) => u)
            .AnyAsync(u => u.Status == UserStatus.Active, cancellationToken);

        if (!hasOther)
            throw new ConflictException("Tổ chức phải còn ít nhất một Admin đang hoạt động.");
    }
}
