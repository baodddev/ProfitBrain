using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Polly.CircuitBreaker;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;

namespace ProfitBrain.Infrastructure.Agent;

internal sealed class AiAgentClient(HttpClient http, IOptions<AgentOptions> options, ILogger<AiAgentClient> logger)
    : IAiAgentClient
{
    private const string Unavailable = "AI Agent đang không khả dụng, vui lòng thử lại sau.";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower
    };

    public async Task<IAsyncEnumerable<AgentEvent>> StreamChatAsync(AgentChatRequest request, CancellationToken ct)
    {
        using var message = new HttpRequestMessage(HttpMethod.Post, "chat/stream")
        {
            Content = JsonContent.Create(request, options: Json)
        };
        if (Activity.Current is { } activity)
            message.Headers.Add("X-Request-Id", activity.TraceId.ToString()); // agent log kèm id này

        HttpResponseMessage response;
        try
        {
            response = await http.SendAsync(message, HttpCompletionOption.ResponseHeadersRead, ct);
        }
        catch (Exception e) when (e is HttpRequestException or BrokenCircuitException ||
                                  (e is TaskCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogError(e, "Không gọi được AI Agent");
            throw new ServiceUnavailableException(Unavailable);
        }

        if (response.IsSuccessStatusCode)
            return ReadEventsAsync(response, options.Value.StreamTimeout, ct);

        using (response)
        {
            var body = await response.Content.ReadAsStringAsync(ct);
            switch (response.StatusCode)
            {
                case HttpStatusCode.BadRequest:
                    logger.LogError("AI Agent từ chối request: {Body}", body);
                    throw new InvalidOperationException("AI Agent từ chối request: " + body);
                case HttpStatusCode.Unauthorized:
                    logger.LogCritical("AI Agent từ chối X-API-Key, kiểm tra Agent:ApiKey / AGENT_API_KEY");
                    throw new ServiceUnavailableException(Unavailable);
                default:
                    logger.LogError("AI Agent trả {Status}: {Body}", (int)response.StatusCode, body);
                    throw new ServiceUnavailableException(Unavailable);
            }
        }
    }

    public async Task<bool> IsHealthyAsync(CancellationToken ct)
    {
        try
        {
            using var response = await http.GetAsync("health", ct);
            return response.IsSuccessStatusCode;
        }
        catch (Exception e) when (e is HttpRequestException or BrokenCircuitException or TaskCanceledException)
        {
            return false;
        }
    }

    /// <summary>HttpClient.Timeout không áp dụng sau khi đã nhận header, nên tự giới hạn cả luồng: agent treo → TimeoutException.</summary>
    private static async IAsyncEnumerable<AgentEvent> ReadEventsAsync(HttpResponseMessage response, TimeSpan timeout,
        [EnumeratorCancellation] CancellationToken ct)
    {
        using (response)
        {
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
            deadline.CancelAfter(timeout);
            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            await using var events = SseReader.ReadAsync(stream, deadline.Token).GetAsyncEnumerator(deadline.Token);
            while (true)
            {
                try
                {
                    if (!await events.MoveNextAsync())
                        yield break;
                }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested)
                {
                    throw new TimeoutException($"AI Agent không trả lời xong sau {timeout}.");
                }

                using var document = JsonDocument.Parse(events.Current.Data);
                yield return new AgentEvent(events.Current.Event, document.RootElement.Clone());
            }
        }
    }
}
