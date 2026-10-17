using System.Text.Json;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Identity;

/// <summary>
/// Authorization Server không xử lý dataset hay chat nên không cần message bus, blob storage hay AI Agent. Handler dataset của Application
/// vẫn được đăng ký (MediatR quét cả assembly) nên cần implementation để DI validate được; gọi tới là lỗi lập trình.
/// </summary>
internal sealed class UnavailableEventPublisher : IEventPublisher
{
    public Task PublishAsync<T>(T message, CancellationToken cancellationToken = default) where T : class =>
        throw new InvalidOperationException("IEventPublisher không khả dụng trên Authorization Server.");
}

internal sealed class UnavailableBlobStorage : IBlobStorage
{
    public Task UploadAsync(string key, Stream content, string contentType, CancellationToken cancellationToken = default) =>
        throw Unavailable();

    public Task<Stream> OpenReadAsync(string key, CancellationToken cancellationToken = default) => throw Unavailable();

    public Task DeleteAsync(string key, CancellationToken cancellationToken = default) => throw Unavailable();

    public Task DeletePrefixAsync(string prefix, CancellationToken cancellationToken = default) => throw Unavailable();

    private static InvalidOperationException Unavailable() =>
        new("IBlobStorage không khả dụng trên Authorization Server.");
}

internal sealed class UnavailableAiAgentClient : IAiAgentClient
{
    public Task<IAsyncEnumerable<AgentEvent>> StreamChatAsync(AgentChatRequest request, CancellationToken ct) =>
        throw new InvalidOperationException("IAiAgentClient không khả dụng trên Authorization Server.");

    public Task<JsonElement> ReportAsync(AgentReportRequest request, CancellationToken ct) =>
        throw new InvalidOperationException("IAiAgentClient không khả dụng trên Authorization Server.");

    public Task<bool> IsHealthyAsync(CancellationToken ct) => Task.FromResult(false);
}
