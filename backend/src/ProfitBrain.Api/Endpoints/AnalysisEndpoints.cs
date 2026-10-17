using System.Text.Json;
using MediatR;
using Microsoft.AspNetCore.Http.Features;
using ProfitBrain.Api.Authorization;
using ProfitBrain.Api.RateLimiting;
using ProfitBrain.Application.Analysis;
using ProfitBrain.Domain.Authorization;

namespace ProfitBrain.Api.Endpoints;

internal sealed record CreateAnalysisSessionRequest(string? Title, Guid[]? DatasetIds);

internal sealed record MessageFeedbackRequest(short Value);

internal sealed record SendMessageRequest(string? Content);

internal static class AnalysisEndpoints
{
    public static void MapAnalysisEndpoints(this RouteGroupBuilder api)
    {
        var analysis = api.MapGroup("/analysis").WithTags("Analysis")
            .RequirePermission(Permissions.AnalysisUse)
            .RequireScope(Scopes.Analysis);

        analysis.MapPost("/sessions", async (CreateAnalysisSessionRequest body, ISender sender, CancellationToken ct) =>
            {
                var session = await sender.Send(new CreateAnalysisSessionCommand(body.Title, body.DatasetIds ?? []), ct);
                return TypedResults.Created($"/api/v1/analysis/sessions/{session.Id}", session);
            })
            .WithSummary("Tạo phiên chat trên đúng một dataset đã có dữ liệu");

        analysis.MapGet("/sessions", ([AsParameters] ListAnalysisSessionsQuery query, ISender sender, CancellationToken ct) =>
                sender.Send(query, ct))
            .WithSummary("Phiên của người dùng hiện tại, mới hoạt động trước");

        analysis.MapDelete("/sessions/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            {
                await sender.Send(new DeleteAnalysisSessionCommand(id), ct);
                return Results.NoContent();
            });

        analysis.MapGet("/sessions/{id:guid}/messages", (Guid id, ISender sender, CancellationToken ct) =>
            sender.Send(new ListAnalysisMessagesQuery(id), ct));

        analysis.MapPost("/sessions/{id:guid}/messages", SendMessageAsync)
            .RequireRateLimiting(ChatRateLimit.Policy)
            .WithSummary("Gửi câu hỏi; response là text/event-stream: step, token, chart, done{message_id,…}, error")
            .Produces(StatusCodes.Status200OK, contentType: "text/event-stream");

        analysis.MapPost("/messages/{id:guid}/feedback",
                async (Guid id, MessageFeedbackRequest body, ISender sender, CancellationToken ct) =>
                {
                    await sender.Send(new SetMessageFeedbackCommand(id, body.Value), ct);
                    return Results.NoContent();
                })
            .WithSummary("Đánh giá câu trả lời: 1 (hữu ích) hoặc -1");
    }

    /// <summary>Mở lượt chat (lỗi lúc này → ProblemDetails bình thường), rồi chuyển tiếp SSE, flush sau mỗi event.</summary>
    private static async Task SendMessageAsync(Guid id, SendMessageRequest body, ISender sender, ChatTurnRelay relay,
        HttpContext http)
    {
        var turn = await sender.Send(new StartChatTurnCommand(id, body.Content ?? ""), http.RequestAborted);

        http.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
        http.Response.ContentType = "text/event-stream";
        http.Response.Headers.CacheControl = "no-cache";
        http.Response.Headers["X-Accel-Buffering"] = "no"; // reverse proxy (nginx) không gom response
        try
        {
            await foreach (var e in relay.RelayAsync(turn, http.RequestAborted))
            {
                await http.Response.WriteAsync($"event: {e.Name}\ndata: {JsonSerializer.Serialize(e.Data)}\n\n",
                    http.RequestAborted);
                await http.Response.Body.FlushAsync(http.RequestAborted);
            }
        }
        catch (OperationCanceledException) when (http.RequestAborted.IsCancellationRequested)
        {
            // Client đã ngắt kết nối; relay đã lưu trạng thái Cancelled.
        }
    }
}
