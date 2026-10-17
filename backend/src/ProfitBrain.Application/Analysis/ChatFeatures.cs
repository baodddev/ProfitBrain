using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Domain.Analysis;
using ProfitBrain.Domain.Audit;

namespace ProfitBrain.Application.Analysis;

/// <summary>Lượt chat đã mở: câu trả lời đang Streaming và luồng event của agent (đã nhận header 200).</summary>
/// <remarks>Phiên, dataset và câu hỏi đi kèm để ghi audit khi agent trả <c>done</c>.</remarks>
public sealed record ChatTurn(Guid AssistantMessageId, Guid SessionId, IReadOnlyList<Guid> DatasetIds, string Question,
    IAsyncEnumerable<AgentEvent> Events);

public sealed record StartChatTurnCommand(Guid SessionId, string Content) : IRequest<ChatTurn>;

internal sealed class StartChatTurnValidator : AbstractValidator<StartChatTurnCommand>
{
    public StartChatTurnValidator() =>
        RuleFor(x => x.Content).Must(c => !string.IsNullOrWhiteSpace(c)).WithMessage("Câu hỏi không được để trống")
            .MaximumLength(ChatLimits.MaxMessageLength).WithMessage("Câu hỏi tối đa 2000 ký tự");
}

internal static class ChatLimits
{
    public const int MaxMessageLength = 2000;
    public const int MaxHistoryMessages = 20; // 10 lượt; agent chỉ dùng 20 message gần nhất
    public const int MaxHistoryContent = 8000;
}

internal sealed class StartChatTurnHandler(IApplicationDbContext db, ICurrentUser user, IAiAgentClient agent,
    ITokenQuota quota, IOptions<QuotaOptions> quotaOptions, TimeProvider clock) : IRequestHandler<StartChatTurnCommand, ChatTurn>
{
    private const string QuotaExceeded = "Tổ chức đã dùng hết hạn mức AI hôm nay. Hạn mức được làm mới lúc 00:00.";

    public async Task<ChatTurn> Handle(StartChatTurnCommand request, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var session = await db.FindOwnedSessionAsync(request.SessionId, user.UserId, ct);
        // Kiểm tra trước khi lưu câu hỏi và gọi agent. Hạn mức "mềm": các câu đang trả lời dở vẫn được cộng sau.
        if (await quota.GetUsedAsync(user.TenantId, QuotaDay.Of(now), ct) >= quotaOptions.Value.DailyTokensPerTenant)
            throw new TooManyRequestsException(QuotaExceeded, QuotaDay.SecondsUntilNextDay(now));
        await db.ReleaseStaleAsync(session.Id, now, ct);

        var ready = await db.Datasets.CountAsync(d => session.DatasetIds.Contains(d.Id) && d.CurrentVersionId != null, ct);
        if (ready != session.DatasetIds.Count)
            throw new ConflictException("Dataset chưa sẵn sàng.");
        // Index unique một phần là lưới an toàn khi hai request đua nhau (23505 → 409).
        if (await db.AnalysisMessages.AnyAsync(m => m.SessionId == session.Id && m.Status == AnalysisMessageStatus.Streaming, ct))
            throw new ConflictException("Phiên đang trả lời câu hỏi trước, vui lòng chờ.");

        var recent = await db.AnalysisMessages.AsNoTracking()
            .Where(m => m.SessionId == session.Id && m.Status == AnalysisMessageStatus.Completed)
            .OrderByDescending(m => m.CreatedAt)
            .Take(ChatLimits.MaxHistoryMessages)
            .Select(m => new AgentTurn(m.Role, m.Content))
            .ToListAsync(ct);
        recent.Reverse();
        var history = recent.Select(t => t with { Content = t.Content[..Math.Min(t.Content.Length, ChatLimits.MaxHistoryContent)] })
            .ToList();

        var content = request.Content.Trim();
        var assistant = AnalysisMessage.AssistantPending(user.TenantId, session.Id, now);
        db.AnalysisMessages.Add(AnalysisMessage.User(user.TenantId, session.Id, content, now));
        db.AnalysisMessages.Add(assistant);
        session.Touch(now);
        await db.SaveChangesAsync(ct);

        try
        {
            var events = await agent.StreamChatAsync(
                new AgentChatRequest(content, history, new AgentScope(user.TenantId, session.DatasetIds)), ct);
            return new ChatTurn(assistant.Id, session.Id, session.DatasetIds, content, events);
        }
        catch (Exception e)
        {
            // Không để câu trả lời Streaming mồ côi khoá phiên 5 phút.
            assistant.Fail(e is ServiceUnavailableException ? "AGENT_UNAVAILABLE" : "INTERNAL_ERROR", clock.GetUtcNow());
            await db.SaveChangesAsync(CancellationToken.None);
            throw;
        }
    }
}

/// <summary>Chuyển tiếp event của agent và lưu kết quả cuối (done / error / huỷ) vào câu trả lời.</summary>
public sealed class ChatTurnRelay(IApplicationDbContext db, ICurrentUser user, ITokenQuota quota, TimeProvider clock,
    ILogger<ChatTurnRelay> logger)
{
    private const string InternalError = "INTERNAL_ERROR";

    public async IAsyncEnumerable<AgentEvent> RelayAsync(ChatTurn turn, [EnumeratorCancellation] CancellationToken ct)
    {
        var message = await db.AnalysisMessages.FirstAsync(m => m.Id == turn.AssistantMessageId, CancellationToken.None);
        await using var events = turn.Events.GetAsyncEnumerator(ct);
        var failure = InternalError;
        try
        {
            while (true)
            {
                AgentEvent current;
                try
                {
                    if (!await events.MoveNextAsync())
                        break;
                    current = events.Current;
                }
                catch (Exception e) when (!ct.IsCancellationRequested)
                {
                    logger.LogError(e, "Luồng SSE của AI Agent bị lỗi");
                    if (e is TimeoutException)
                        failure = "TIMEOUT";
                    break;
                }

                if (current.Name == "done")
                {
                    yield return await CompleteAsync(turn, message, current.Data);
                    yield break;
                }
                if (current.Name == "error")
                {
                    var code = current.Data.TryGetProperty("code", out var c) ? c.GetString() ?? InternalError : InternalError;
                    message.Fail(code[..Math.Min(code.Length, 50)], clock.GetUtcNow());
                    await db.SaveChangesAsync(CancellationToken.None);
                    yield return current;
                    yield break;
                }
                yield return current;
            }

            // Luồng kết thúc, lỗi hoặc quá hạn mà không có done/error.
            message.Fail(failure, clock.GetUtcNow());
            await db.SaveChangesAsync(CancellationToken.None);
            yield return new AgentEvent("error", JsonSerializer.SerializeToElement(
                new { code = failure, message = "Xử lý thất bại, vui lòng thử lại." }));
        }
        finally
        {
            // Client ngắt kết nối (RequestAborted) hoặc ghi response lỗi giữa chừng.
            if (message.Status == AnalysisMessageStatus.Streaming)
            {
                message.Cancel(clock.GetUtcNow());
                await db.SaveChangesAsync(CancellationToken.None);
            }
        }
    }

    private async Task<AgentEvent> CompleteAsync(ChatTurn turn, AnalysisMessage message, JsonElement done)
    {
        var usage = done.TryGetProperty("usage", out var u) ? u : default;
        var artifacts = new JsonObject
        {
            ["charts"] = done.TryGetProperty("charts", out var charts) ? JsonNode.Parse(charts.GetRawText()) : new JsonArray(),
            ["sql"] = done.TryGetProperty("sql", out var sql) ? JsonNode.Parse(sql.GetRawText()) : new JsonArray()
        };
        var now = clock.GetUtcNow();
        var tokens = Usage(usage, "input_tokens") + Usage(usage, "output_tokens");
        message.Complete(
            done.TryGetProperty("answer", out var answer) ? answer.GetString() ?? "" : "",
            artifacts.ToJsonString(),
            Usage(usage, "input_tokens"), Usage(usage, "output_tokens"), Usage(usage, "latency_ms"),
            now);
        // "AI đã đọc dữ liệu gì": ghi cùng SaveChanges để câu trả lời hoàn tất luôn có audit.
        db.AuditLogs.Add(AuditLog.Record(message.TenantId, user.UserId, AuditActions.AnalysisQuery, "analysis_message",
            message.Id, new JsonObject
            {
                ["session_id"] = turn.SessionId,
                ["dataset_ids"] = new JsonArray(turn.DatasetIds.Select(id => (JsonNode)id).ToArray()),
                ["question"] = turn.Question,
                ["sql"] = artifacts["sql"]?.DeepClone()
            }.ToJsonString(), now));
        await db.SaveChangesAsync(CancellationToken.None);
        await quota.AddAsync(message.TenantId, QuotaDay.Of(now), tokens, CancellationToken.None);

        var forwarded = JsonNode.Parse(done.GetRawText())!.AsObject();
        forwarded["message_id"] = message.Id;
        return new AgentEvent("done", JsonSerializer.SerializeToElement(forwarded));
    }

    private static int Usage(JsonElement usage, string name) =>
        usage.ValueKind == JsonValueKind.Object && usage.TryGetProperty(name, out var v) && v.TryGetInt32(out var n) ? n : 0;
}
