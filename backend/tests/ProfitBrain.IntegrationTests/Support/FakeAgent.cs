using System.Collections.Concurrent;
using System.Net;
using System.Text;
using System.Text.Json;

namespace ProfitBrain.IntegrationTests.Support;

/// <summary>
/// AI Agent giả ở mức HttpMessageHandler: trả SSE mẫu theo hợp đồng của business-analytics-agent.
/// Kịch bản đăng ký theo dataset (scope.dataset_ids[0]) để các test chạy song song không giẫm nhau.
/// </summary>
public sealed class FakeAgent : HttpMessageHandler
{
    public delegate Task<HttpResponseMessage> Scenario(CancellationToken ct);

    public sealed record Received(string Path, JsonElement Body, string? ApiKey, string? TraceParent);

    public const string DefaultAnswer = "Theo dữ liệu: 3 đơn";

    public const string ChartJson = """{"type":"bar","title":"T","x":"k","y":"v","data":[{"k":"A","v":1}]}""";

    /// <summary>Kết quả /report mẫu: đủ 7 KPI, 2 section, summary Markdown.</summary>
    public const string SampleReport = """
        {"period":{"from":"2025-01-01","to":"2025-12-31","region":null},
         "kpis":{"revenue":3000,"gross_profit":1500,"gross_margin_pct":50,"orders":4,"units":7,"discount":30,"avg_order_value":750},
         "sections":[
           {"title":"Theo danh mục","table":[{"category":"X","revenue":2900,"gross_profit":1400,"orders":3},{"category":"Y","revenue":500,"gross_profit":500,"orders":1}],
            "chart":{"type":"bar","title":"Theo danh mục","x":"category","y":"revenue","data":[{"category":"X","revenue":2900,"gross_profit":1400,"orders":3},{"category":"Y","revenue":500,"gross_profit":500,"orders":1}]}},
           {"title":"Doanh thu theo tháng","table":[{"month":"2025-01","revenue":1500,"gross_profit":900,"orders":2},{"month":"2025-02","revenue":1500,"gross_profit":600,"orders":1}],
            "chart":{"type":"line","title":"Doanh thu theo tháng","x":"month","y":"revenue","data":[{"month":"2025-01","revenue":1500,"gross_profit":900,"orders":2},{"month":"2025-02","revenue":1500,"gross_profit":600,"orders":1}]}}],
         "summary":"## Nhận xét\n- Doanh thu **tăng**.\n## Đề xuất\n- Giữ giá."}
        """;

    private readonly ConcurrentDictionary<Guid, Scenario> _scripts = new();
    private readonly ConcurrentDictionary<Guid, Scenario> _reportScripts = new();

    /// <summary>Mọi request /chat/stream và /report đã nhận (kể cả lần retry).</summary>
    public ConcurrentQueue<Received> Requests { get; } = new();

    public void Script(Guid datasetId, Scenario scenario) => _scripts[datasetId] = scenario;

    public void ScriptReport(Guid datasetId, Scenario scenario) => _reportScripts[datasetId] = scenario;

    public int CallsFor(Guid datasetId) => Requests.Count(r => DatasetOf(r.Body) == datasetId);

    public int ReportCallsFor(Guid datasetId) =>
        Requests.Count(r => r.Path == "/report" && DatasetOf(r.Body) == datasetId);

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        if (request.RequestUri!.AbsolutePath == "/health")
            return Json(HttpStatusCode.OK, """{"status":"ok","db":"ok"}""");

        var body = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(ct)).RootElement.Clone();
        var path = request.RequestUri.AbsolutePath;
        Requests.Enqueue(new Received(path, body,
            request.Headers.TryGetValues("X-API-Key", out var keys) ? keys.Single() : null,
            request.Headers.TryGetValues("traceparent", out var trace) ? trace.Single() : null));
        var (scripts, fallback) = path == "/report" ? (_reportScripts, Report(SampleReport)) : (_scripts, Answer(DefaultAnswer));
        var scenario = DatasetOf(body) is { } id && scripts.TryGetValue(id, out var s) ? s : fallback;
        return await scenario(ct);
    }

    public static Scenario Answer(string answer) => _ => Task.FromResult(Sse(
        ("step", """{"tool":"run_sql","sql":"SELECT 1"}"""),
        ("token", """{"text":"Theo "}"""),
        ("chart", ChartJson),
        ("done", JsonSerializer.Serialize(new
        {
            answer,
            charts = new[] { JsonDocument.Parse(ChartJson).RootElement },
            sql = new[] { "SELECT 1" },
            usage = new { steps = 2, latency_ms = 1234, input_tokens = 100, output_tokens = 20 }
        }))));

    public static Scenario StreamError(string code) => _ => Task.FromResult(Sse(
        ("step", """{"tool":"run_sql","sql":"SELECT 1"}"""),
        ("error", JsonSerializer.Serialize(new { code, message = "Xử lý thất bại, vui lòng thử lại." }))));

    public static Scenario Status(HttpStatusCode code) =>
        _ => Task.FromResult(Json(code, """{"error":{"code":"X","message":"x"}}"""));

    /// <summary>Gửi một event step rồi treo tới khi bên đọc huỷ.</summary>
    public static Scenario Hang(TaskCompletionSource started) => _ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
    {
        Content = new StreamContent(new HangingStream(
            Encoding.UTF8.GetBytes("event: step\ndata: {\"tool\":\"run_sql\",\"sql\":\"SELECT 1\"}\n\n"), started))
    });

    public static Scenario Report(string json) => _ => Task.FromResult(Json(HttpStatusCode.OK, json));

    public static Scenario Unreachable() => _ => throw new HttpRequestException("Connection refused");

    private static Guid? DatasetOf(JsonElement body) =>
        body.TryGetProperty("scope", out var scope) && scope.TryGetProperty("dataset_ids", out var ids) &&
        ids.GetArrayLength() > 0 ? ids[0].GetGuid() : null;

    private static HttpResponseMessage Json(HttpStatusCode code, string json) =>
        new(code) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static HttpResponseMessage Sse(params (string Event, string Data)[] events)
    {
        var text = string.Concat(events.Select(e => $"event: {e.Event}\ndata: {e.Data}\n\n"));
        return new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(text, Encoding.UTF8, "text/event-stream")
        };
    }

    private sealed class HangingStream(byte[] first, TaskCompletionSource started) : Stream
    {
        private bool _sent;

        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct = default)
        {
            if (!_sent)
            {
                _sent = true;
                first.CopyTo(buffer);
                return first.Length;
            }
            started.TrySetResult();
            await Task.Delay(Timeout.Infinite, ct);
            return 0;
        }

        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken ct) =>
            ReadAsync(buffer.AsMemory(offset, count), ct).AsTask();

        public override int Read(byte[] buffer, int offset, int count) => ReadAsync(buffer, offset, count).GetAwaiter().GetResult();
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
