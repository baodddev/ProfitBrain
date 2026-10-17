using System.Diagnostics;
using System.Net.Http;

namespace ProfitBrain.Infrastructure.Agent;

/// <summary>
/// Gắn <c>traceparent</c> của Activity hiện tại vào request tới agent để log hai bên nối được với nhau (agent A7).
/// Propagator mặc định của .NET nằm trong SocketsHttpHandler nên bị bỏ qua khi thay primary handler; nó cũng
/// không ghi đè header đã có, nên khi chạy thật không bị trùng.
/// </summary>
internal sealed class AgentTraceHandler : DelegatingHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        if (Activity.Current is { IdFormat: ActivityIdFormat.W3C } activity && !request.Headers.Contains("traceparent"))
            request.Headers.TryAddWithoutValidation("traceparent", activity.Id);
        return base.SendAsync(request, ct);
    }
}
