using System.Text.Json;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Models;

namespace ProfitBrain.Application.Audit;

public sealed record AuditLogDto(Guid Id, Guid? UserId, string? UserEmail, string Action, string? EntityType,
    Guid? EntityId, JsonElement Metadata, DateTimeOffset CreatedAt);

public sealed record ListAuditLogsQuery(int Page = 1, int PageSize = 20, string? Action = null)
    : IRequest<PagedResult<AuditLogDto>>;

internal sealed class ListAuditLogsValidator : AbstractValidator<ListAuditLogsQuery>
{
    public ListAuditLogsValidator()
    {
        this.ApplyPagingRules(x => x.Page, x => x.PageSize);
        RuleFor(x => x.Action).MaximumLength(100);
    }
}

/// <summary>Nhật ký của tenant hiện tại (RLS), mới nhất trước; email lấy theo user, null nếu user không còn.</summary>
internal sealed class ListAuditLogsHandler(IApplicationDbContext db)
    : IRequestHandler<ListAuditLogsQuery, PagedResult<AuditLogDto>>
{
    public async Task<PagedResult<AuditLogDto>> Handle(ListAuditLogsQuery request, CancellationToken ct)
    {
        var logs = db.AuditLogs.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(request.Action))
            logs = logs.Where(a => a.Action == request.Action);

        var page = await logs
            .GroupJoin(db.Users, a => a.UserId, u => u.Id, (a, users) => new { a, users })
            .SelectMany(x => x.users.DefaultIfEmpty(), (x, u) => new
            {
                x.a.Id, x.a.UserId, UserEmail = u == null ? null : u.Email, x.a.Action, x.a.EntityType, x.a.EntityId,
                x.a.Metadata, x.a.CreatedAt
            })
            .OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id)
            .ToPagedResultAsync(request.Page, request.PageSize, ct);

        return new PagedResult<AuditLogDto>(
            page.Items.Select(a => new AuditLogDto(a.Id, a.UserId, a.UserEmail, a.Action, a.EntityType, a.EntityId,
                JsonDocument.Parse(a.Metadata).RootElement.Clone(), a.CreatedAt)).ToList(),
            page.Page, page.PageSize, page.TotalCount);
    }
}
