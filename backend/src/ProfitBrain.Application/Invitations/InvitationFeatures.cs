using FluentValidation;
using FluentValidation.Results;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Security;
using ProfitBrain.Domain.Users;

namespace ProfitBrain.Application.Invitations;

public sealed record InvitationInfoDto(string Email, string TenantName, string RoleName, DateTimeOffset ExpiresAt);

/// <summary>Dùng bởi trang đăng ký trên Authorization Server. Trả null nếu token không hợp lệ/hết hạn.</summary>
public sealed record GetInvitationQuery(string Token) : IRequest<InvitationInfoDto?>;

internal sealed class GetInvitationHandler(IApplicationDbContext db, TimeProvider clock)
    : IRequestHandler<GetInvitationQuery, InvitationInfoDto?>
{
    public async Task<InvitationInfoDto?> Handle(GetInvitationQuery request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Token))
            return null;

        var hash = OpaqueToken.Hash(request.Token);
        var now = clock.GetUtcNow();

        return await db.Invitations.IgnoreQueryFilters().AsNoTracking()
            .Where(i => i.TokenHash == hash && i.AcceptedAt == null && i.ExpiresAt > now)
            .Join(db.Tenants, i => i.TenantId, t => t.Id, (i, t) => new { i, t })
            .Join(db.Roles.IgnoreQueryFilters(), x => x.i.RoleId, r => r.Id,
                (x, r) => new InvitationInfoDto(x.i.Email, x.t.Name, r.Name!, x.i.ExpiresAt))
            .FirstOrDefaultAsync(cancellationToken);
    }
}

public sealed record AcceptInvitationCommand(string Token, string FullName, string Password) : IRequest<Guid>;

internal sealed class AcceptInvitationValidator : AbstractValidator<AcceptInvitationCommand>
{
    public AcceptInvitationValidator()
    {
        RuleFor(x => x.Token).NotEmpty();
        RuleFor(x => x.FullName).NotEmpty().WithMessage("Họ tên không được để trống").MaximumLength(200);
        RuleFor(x => x.Password).NotEmpty().WithMessage("Mật khẩu không được để trống");
    }
}

internal sealed class AcceptInvitationHandler(IApplicationDbContext db, UserManager<User> userManager, TimeProvider clock)
    : IRequestHandler<AcceptInvitationCommand, Guid>
{
    public async Task<Guid> Handle(AcceptInvitationCommand request, CancellationToken cancellationToken)
    {
        var hash = OpaqueToken.Hash(request.Token);
        var now = clock.GetUtcNow();

        var invitation = await db.Invitations.IgnoreQueryFilters()
            .FirstOrDefaultAsync(i => i.TokenHash == hash, cancellationToken);
        if (invitation is null || !invitation.IsUsable(now))
            throw Invalid("token", "Lời mời không hợp lệ hoặc đã hết hạn.");

        if (await db.Users.IgnoreQueryFilters().AnyAsync(u => u.NormalizedEmail == invitation.NormalizedEmail, cancellationToken))
            throw Invalid("token", "Email này đã có tài khoản.");

        var user = new User
        {
            Id = Guid.NewGuid(),
            TenantId = invitation.TenantId,
            UserName = invitation.Email,
            Email = invitation.Email,
            // Mở được link trong email mời đã chứng minh quyền sở hữu email.
            EmailConfirmed = true,
            FullName = request.FullName.Trim(),
            Status = UserStatus.Active,
            LockoutEnabled = true,
            CreatedAt = now
        };

        // Theo dõi các thay đổi trước để UserManager.CreateAsync lưu tất cả trong một SaveChanges.
        invitation.Accept(now);
        db.UserRoles.Add(new IdentityUserRole<Guid> { UserId = user.Id, RoleId = invitation.RoleId });

        var result = await userManager.CreateAsync(user, request.Password);
        if (!result.Succeeded)
            throw new ValidationException(result.Errors.Select(e =>
                new ValidationFailure(e.Code.Contains("Password") ? "password" : "user", e.Description)));

        return user.Id;
    }

    private static ValidationException Invalid(string property, string message) =>
        new([new ValidationFailure(property, message)]);
}
