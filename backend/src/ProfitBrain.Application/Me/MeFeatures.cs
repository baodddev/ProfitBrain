using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;

namespace ProfitBrain.Application.Me;

public sealed record TenantSummaryDto(Guid Id, string Name, string Plan);

public sealed record MeDto(
    Guid Id,
    string Email,
    string FullName,
    TenantSummaryDto Tenant,
    IReadOnlyList<string> Roles,
    IReadOnlyList<string> Permissions);

/// <summary>Thông tin user + permission hiệu lực, frontend dùng để ẩn/hiện UI.</summary>
public sealed record GetMeQuery : IRequest<MeDto>;

internal sealed class GetMeHandler(IApplicationDbContext db, ICurrentUser currentUser, IPermissionService permissions)
    : IRequestHandler<GetMeQuery, MeDto>
{
    public async Task<MeDto> Handle(GetMeQuery request, CancellationToken cancellationToken)
    {
        var me = await db.Users.AsNoTracking()
            .Where(u => u.Id == currentUser.UserId)
            .Join(db.Tenants, u => u.TenantId, t => t.Id, (u, t) => new { u.Id, u.Email, u.FullName, Tenant = t })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("người dùng", currentUser.UserId);

        // Dùng role trong token để khớp đúng với quyền mà API đang áp dụng.
        var roles = currentUser.Roles;
        var effective = await permissions.GetPermissionsAsync(currentUser.TenantId, roles, cancellationToken);

        return new MeDto(
            me.Id,
            me.Email ?? string.Empty,
            me.FullName,
            new TenantSummaryDto(me.Tenant.Id, me.Tenant.Name, me.Tenant.Plan.ToString()),
            roles,
            effective.Order().ToList());
    }
}

public sealed record UpdateProfileCommand(string FullName) : IRequest;

internal sealed class UpdateProfileValidator : AbstractValidator<UpdateProfileCommand>
{
    public UpdateProfileValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().WithMessage("Họ tên không được để trống").MaximumLength(200);
    }
}

internal sealed class UpdateProfileHandler(IApplicationDbContext db, ICurrentUser currentUser)
    : IRequestHandler<UpdateProfileCommand>
{
    public async Task Handle(UpdateProfileCommand request, CancellationToken cancellationToken)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == currentUser.UserId, cancellationToken)
            ?? throw new NotFoundException("người dùng", currentUser.UserId);

        user.FullName = request.FullName.Trim();
        await db.SaveChangesAsync(cancellationToken);
    }
}

public sealed record GetMySessionsQuery : IRequest<IReadOnlyList<SessionDto>>;

internal sealed class GetMySessionsHandler(ISessionService sessions, ICurrentUser currentUser)
    : IRequestHandler<GetMySessionsQuery, IReadOnlyList<SessionDto>>
{
    public Task<IReadOnlyList<SessionDto>> Handle(GetMySessionsQuery request, CancellationToken cancellationToken) =>
        sessions.ListAsync(currentUser.UserId, cancellationToken);
}

public sealed record RevokeMySessionCommand(string SessionId) : IRequest;

internal sealed class RevokeMySessionHandler(ISessionService sessions, ICurrentUser currentUser)
    : IRequestHandler<RevokeMySessionCommand>
{
    public async Task Handle(RevokeMySessionCommand request, CancellationToken cancellationToken)
    {
        if (!await sessions.RevokeAsync(currentUser.UserId, request.SessionId, cancellationToken))
            throw new NotFoundException("phiên đăng nhập", request.SessionId);
    }
}
