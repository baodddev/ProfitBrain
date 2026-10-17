using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Analysis;

public enum AnalysisMessageStatus : short
{
    Streaming = 0,
    Completed = 1,
    Failed = 2,
    Cancelled = 3
}

/// <summary>
/// Một tin nhắn trong phiên. Câu hỏi lưu luôn ở trạng thái Completed; câu trả lời đi
/// Streaming → Completed | Failed | Cancelled.
/// </summary>
public class AnalysisMessage : ITenantOwned
{
    public const string UserRole = "user";
    public const string AssistantRole = "assistant";

    private AnalysisMessage() { }

    private AnalysisMessage(Guid tenantId, Guid sessionId, string role, string content,
        AnalysisMessageStatus status, DateTimeOffset createdAt)
    {
        Id = Guid.NewGuid();
        TenantId = tenantId;
        SessionId = sessionId;
        Role = role;
        Content = content;
        Status = status;
        CreatedAt = createdAt;
    }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid SessionId { get; private set; }
    public string Role { get; private set; } = null!;
    public string Content { get; private set; } = null!;
    /// <summary>jsonb <c>{"charts": [...], "sql": [...]}</c> lấy từ event done của agent.</summary>
    public string? Artifacts { get; private set; }
    public AnalysisMessageStatus Status { get; private set; }
    public string? ErrorCode { get; private set; }
    public int? TokenInput { get; private set; }
    public int? TokenOutput { get; private set; }
    public int? LatencyMs { get; private set; }
    public short? Feedback { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? CompletedAt { get; private set; }

    public static AnalysisMessage User(Guid tenantId, Guid sessionId, string content, DateTimeOffset now) =>
        new(tenantId, sessionId, UserRole, content, AnalysisMessageStatus.Completed, now) { CompletedAt = now };

    // +1 µs để câu trả lời luôn xếp sau câu hỏi tạo cùng lúc (Postgres lưu tới micro giây).
    public static AnalysisMessage AssistantPending(Guid tenantId, Guid sessionId, DateTimeOffset now) =>
        new(tenantId, sessionId, AssistantRole, "", AnalysisMessageStatus.Streaming, now.AddMicroseconds(1));

    public void Complete(string answer, string artifactsJson, int inputTokens, int outputTokens, int latencyMs,
        DateTimeOffset now)
    {
        Finish(AnalysisMessageStatus.Completed, now);
        Content = answer;
        Artifacts = artifactsJson;
        TokenInput = inputTokens;
        TokenOutput = outputTokens;
        LatencyMs = latencyMs;
    }

    public void Fail(string errorCode, DateTimeOffset now)
    {
        Finish(AnalysisMessageStatus.Failed, now);
        ErrorCode = errorCode;
    }

    public void Cancel(DateTimeOffset now) => Finish(AnalysisMessageStatus.Cancelled, now);

    public void SetFeedback(short value)
    {
        if (Role != AssistantRole || Status != AnalysisMessageStatus.Completed)
            throw new InvalidOperationException("Chỉ đánh giá được câu trả lời đã hoàn tất.");
        if (value is not (1 or -1))
            throw new InvalidOperationException("Đánh giá phải là 1 hoặc -1.");
        Feedback = value;
    }

    private void Finish(AnalysisMessageStatus status, DateTimeOffset now)
    {
        if (Status != AnalysisMessageStatus.Streaming)
            throw new InvalidOperationException($"Tin nhắn đã kết thúc ở trạng thái {Status}.");
        Status = status;
        CompletedAt = now;
    }
}
