using System.Text.Json;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Common.Models;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Domain.Analysis;

namespace ProfitBrain.Application.Analysis;

public sealed record AnalysisSessionDto(
    Guid Id,
    string Title,
    IReadOnlyList<Guid> DatasetIds,
    DateTimeOffset CreatedAt,
    DateTimeOffset LastActivityAt);

public sealed record AnalysisMessageDto(
    Guid Id,
    string Role,
    string Content,
    JsonElement? Artifacts,
    AnalysisMessageStatus Status,
    string? ErrorCode,
    short? Feedback,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt);

internal static class AnalysisSessionAccess
{
    /// <summary>Câu trả lời Streaming quá lâu coi như treo (API restart, mất kết nối giữa chừng).</summary>
    public static readonly TimeSpan StaleAfter = TimeSpan.FromMinutes(5);

    public static async Task<AnalysisSession> FindOwnedSessionAsync(this IApplicationDbContext db, Guid id, Guid userId,
        CancellationToken ct) =>
        await db.AnalysisSessions.FirstOrDefaultAsync(s => s.Id == id && s.UserId == userId, ct)
        ?? throw new NotFoundException("phiên phân tích", id);

    public static Task ReleaseStaleAsync(this IApplicationDbContext db, Guid sessionId, DateTimeOffset now,
        CancellationToken ct)
    {
        var cutoff = now - StaleAfter;
        return db.AnalysisMessages
            .Where(m => m.SessionId == sessionId && m.Status == AnalysisMessageStatus.Streaming && m.CreatedAt < cutoff)
            .ExecuteUpdateAsync(s => s
                .SetProperty(m => m.Status, AnalysisMessageStatus.Failed)
                .SetProperty(m => m.ErrorCode, "TIMEOUT")
                .SetProperty(m => m.CompletedAt, now), ct);
    }

    public static AnalysisSessionDto ToDto(this AnalysisSession s) =>
        new(s.Id, s.Title, s.DatasetIds, s.CreatedAt, s.LastActivityAt);
}

public sealed record CreateAnalysisSessionCommand(string? Title, IReadOnlyList<Guid> DatasetIds)
    : IRequest<AnalysisSessionDto>;

internal sealed class CreateAnalysisSessionValidator : AbstractValidator<CreateAnalysisSessionCommand>
{
    public CreateAnalysisSessionValidator()
    {
        // Agent hiện chỉ nhận đúng 1 dataset: gộp nhiều dataset trùng dữ liệu sẽ cộng hai lần (spec 5.1).
        RuleFor(x => x.DatasetIds).NotNull().Must(ids => ids is { Count: 1 } && ids[0] != Guid.Empty)
            .WithMessage("Chọn đúng một dataset.");
        RuleFor(x => x.Title).MaximumLength(200);
    }
}

internal sealed class CreateAnalysisSessionHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock)
    : IRequestHandler<CreateAnalysisSessionCommand, AnalysisSessionDto>
{
    public async Task<AnalysisSessionDto> Handle(CreateAnalysisSessionCommand request, CancellationToken ct)
    {
        var dataset = await db.FindDatasetAsync(request.DatasetIds[0], ct);
        if (dataset.CurrentVersionId is null)
            throw new ConflictException("Dataset chưa có dữ liệu sẵn sàng.");

        var title = string.IsNullOrWhiteSpace(request.Title) ? "Phân tích " + dataset.Name : request.Title.Trim();
        var session = new AnalysisSession(user.TenantId, user.UserId, title[..Math.Min(title.Length, 200)],
            request.DatasetIds, clock.GetUtcNow());
        db.AnalysisSessions.Add(session);
        await db.SaveChangesAsync(ct);
        return session.ToDto();
    }
}

public sealed record ListAnalysisSessionsQuery(int Page = 1, int PageSize = 20)
    : IRequest<PagedResult<AnalysisSessionDto>>;

internal sealed class ListAnalysisSessionsValidator : AbstractValidator<ListAnalysisSessionsQuery>
{
    public ListAnalysisSessionsValidator() => this.ApplyPagingRules(x => x.Page, x => x.PageSize);
}

internal sealed class ListAnalysisSessionsHandler(IApplicationDbContext db, ICurrentUser user)
    : IRequestHandler<ListAnalysisSessionsQuery, PagedResult<AnalysisSessionDto>>
{
    public Task<PagedResult<AnalysisSessionDto>> Handle(ListAnalysisSessionsQuery request, CancellationToken ct) =>
        db.AnalysisSessions.AsNoTracking()
            .Where(s => s.UserId == user.UserId)
            .OrderByDescending(s => s.LastActivityAt)
            .Select(s => new AnalysisSessionDto(s.Id, s.Title, s.DatasetIds, s.CreatedAt, s.LastActivityAt))
            .ToPagedResultAsync(request.Page, request.PageSize, ct);
}

public sealed record DeleteAnalysisSessionCommand(Guid Id) : IRequest;

internal sealed class DeleteAnalysisSessionHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock)
    : IRequestHandler<DeleteAnalysisSessionCommand>
{
    public async Task Handle(DeleteAnalysisSessionCommand request, CancellationToken ct)
    {
        var session = await db.FindOwnedSessionAsync(request.Id, user.UserId, ct);
        session.Delete(clock.GetUtcNow());
        await db.SaveChangesAsync(ct);
    }
}

public sealed record ListAnalysisMessagesQuery(Guid SessionId) : IRequest<IReadOnlyList<AnalysisMessageDto>>;

internal sealed class ListAnalysisMessagesHandler(IApplicationDbContext db, ICurrentUser user, TimeProvider clock)
    : IRequestHandler<ListAnalysisMessagesQuery, IReadOnlyList<AnalysisMessageDto>>
{
    public async Task<IReadOnlyList<AnalysisMessageDto>> Handle(ListAnalysisMessagesQuery request, CancellationToken ct)
    {
        var session = await db.FindOwnedSessionAsync(request.SessionId, user.UserId, ct);
        await db.ReleaseStaleAsync(session.Id, clock.GetUtcNow(), ct);

        // shortcut: trả mọi message của phiên, phân trang khi phiên dài > vài trăm message.
        var messages = await db.AnalysisMessages.AsNoTracking()
            .Where(m => m.SessionId == session.Id)
            .OrderBy(m => m.CreatedAt)
            .ToListAsync(ct);
        return messages.Select(m => new AnalysisMessageDto(m.Id, m.Role, m.Content,
            m.Artifacts is null ? null : JsonDocument.Parse(m.Artifacts).RootElement.Clone(),
            m.Status, m.ErrorCode, m.Feedback, m.CreatedAt, m.CompletedAt)).ToList();
    }
}

public sealed record SetMessageFeedbackCommand(Guid MessageId, short Value) : IRequest;

internal sealed class SetMessageFeedbackValidator : AbstractValidator<SetMessageFeedbackCommand>
{
    public SetMessageFeedbackValidator() =>
        RuleFor(x => x.Value).Must(v => v is 1 or -1).WithMessage("Đánh giá phải là 1 hoặc -1.");
}

internal sealed class SetMessageFeedbackHandler(IApplicationDbContext db, ICurrentUser user)
    : IRequestHandler<SetMessageFeedbackCommand>
{
    public async Task Handle(SetMessageFeedbackCommand request, CancellationToken ct)
    {
        var message = await (from m in db.AnalysisMessages
                             join s in db.AnalysisSessions on m.SessionId equals s.Id
                             where m.Id == request.MessageId && s.UserId == user.UserId
                             select m).FirstOrDefaultAsync(ct)
                      ?? throw new NotFoundException("tin nhắn", request.MessageId);
        if (message.Role != AnalysisMessage.AssistantRole || message.Status != AnalysisMessageStatus.Completed)
            throw new ConflictException("Chỉ đánh giá được câu trả lời đã hoàn tất.");

        message.SetFeedback(request.Value);
        await db.SaveChangesAsync(ct);
    }
}
