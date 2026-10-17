using System.Text.Json;

namespace ProfitBrain.Application.Abstractions;

/// <summary>AI Agent (repo business-analytics-agent), gọi bằng X-API-Key qua mạng nội bộ (spec agent-integration mục 5).</summary>
public interface IAiAgentClient
{
    /// <summary>
    /// Trả về khi agent đã gửi header 200. Lỗi trước đó: <see cref="Common.Exceptions.ServiceUnavailableException"/>
    /// (không kết nối được, sai key, sai URL) hoặc <see cref="InvalidOperationException"/> (agent từ chối body — lỗi lập trình).
    /// </summary>
    Task<IAsyncEnumerable<AgentEvent>> StreamChatAsync(AgentChatRequest request, CancellationToken ct);

    /// <summary><c>POST /report</c> (5–30 giây). Lỗi như <see cref="StreamChatAsync"/>; trả nguyên JSON của agent.</summary>
    Task<JsonElement> ReportAsync(AgentReportRequest request, CancellationToken ct);

    Task<bool> IsHealthyAsync(CancellationToken ct);
}

/// <summary>Agent trả 400 (body sai): lỗi lập trình, gọi lại không khác — không retry.</summary>
public sealed class AgentRejectedException(string message) : InvalidOperationException(message);

public sealed record AgentReportRequest(DateOnly From, DateOnly To, string? Region, AgentScope Scope);

public sealed record AgentChatRequest(string Message, IReadOnlyList<AgentTurn> History, AgentScope Scope);

public sealed record AgentTurn(string Role, string Content);

public sealed record AgentScope(Guid TenantId, IReadOnlyList<Guid> DatasetIds);

/// <summary>Một event SSE của agent: step, token, chart, done, error.</summary>
public sealed record AgentEvent(string Name, JsonElement Data);
