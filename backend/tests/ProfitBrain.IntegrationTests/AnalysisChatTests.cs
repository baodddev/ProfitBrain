using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Domain.Analysis;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Infrastructure.Agent;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>Lượt chat qua SSE với agent giả: lưu kết quả, khoá gửi trùng, huỷ, lỗi agent (spec agent-integration mục 5–6).</summary>
public class AnalysisChatTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin, AnalysisApi.Scopes);

    private async Task<(Guid DatasetId, Guid SessionId)> SessionAsync()
    {
        var (datasetId, _) = await DatasetApi.ImportReadyAsync(Admin, DatasetTestFiles.KpiCsv(), DatasetTestFiles.KpiMapping());
        return (datasetId, await AnalysisApi.CreateSessionAsync(Admin, datasetId));
    }

    private async Task<AnalysisMessage> AssistantAsync(Guid sessionId)
    {
        await using var db = AnalysisApi.AdminDb(factory);
        return await db.AnalysisMessages.AsNoTracking()
            .Where(m => m.SessionId == sessionId && m.Role == AnalysisMessage.AssistantRole)
            .OrderByDescending(m => m.CreatedAt).FirstAsync();
    }

    [DockerFact]
    public async Task Answer_is_streamed_and_saved()
    {
        var (datasetId, sessionId) = await SessionAsync();
        factory.Agent.Script(datasetId, FakeAgent.Answer("Theo dữ liệu: 3 đơn"));

        var (response, events) = await AnalysisApi.SendAsync(Admin, sessionId, "Có bao nhiêu đơn?");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.MediaType.Should().Be("text/event-stream");
        events.Select(e => e.Event).Should().Equal("step", "token", "chart", "done");
        var messageId = events[^1].Data.GetProperty("message_id").GetGuid();

        var messages = await AnalysisApi.MessagesAsync(Admin, sessionId);
        messages.Should().HaveCount(2);
        messages[0].GetProperty("role").GetString().Should().Be("user");
        messages[0].GetProperty("content").GetString().Should().Be("Có bao nhiêu đơn?");
        var answer = messages[1];
        answer.GetProperty("id").GetGuid().Should().Be(messageId);
        answer.GetProperty("status").GetString().Should().Be("Completed");
        answer.GetProperty("content").GetString().Should().Be("Theo dữ liệu: 3 đơn");
        answer.GetProperty("artifacts").GetProperty("sql")[0].GetString().Should().Be("SELECT 1");
        answer.GetProperty("artifacts").GetProperty("charts")[0].GetProperty("type").GetString().Should().Be("bar");

        var saved = await AssistantAsync(sessionId);
        saved.TokenInput.Should().Be(100);
        saved.TokenOutput.Should().Be(20);
        saved.LatencyMs.Should().Be(1234);
    }

    [DockerFact]
    public async Task History_is_last_20_completed_messages_truncated()
    {
        var (datasetId, sessionId) = await SessionAsync();
        var start = DateTimeOffset.UtcNow.AddHours(-1);
        await using (var db = AnalysisApi.AdminDb(factory))
        {
            for (var i = 0; i < 30; i++)
            {
                var at = start.AddSeconds(i * 10);
                if (i % 2 == 0)
                {
                    db.AnalysisMessages.Add(AnalysisMessage.User(ApiFactory.TenantA, sessionId, $"hỏi {i}", at));
                    continue;
                }
                var answer = AnalysisMessage.AssistantPending(ApiFactory.TenantA, sessionId, at);
                answer.Complete(i == 29 ? new string('x', 9000) : $"đáp {i}", "{}", 0, 0, 0, at);
                db.AnalysisMessages.Add(answer);
            }
            var failed = AnalysisMessage.AssistantPending(ApiFactory.TenantA, sessionId, start.AddSeconds(301));
            failed.Fail("LLM_ERROR", start.AddSeconds(301));
            db.AnalysisMessages.Add(failed);
            await db.SaveChangesAsync();
        }

        (await AnalysisApi.SendAsync(Admin, sessionId, "câu mới")).Response.StatusCode.Should().Be(HttpStatusCode.OK);

        var body = factory.Agent.Requests.Last(r => r.Body.GetProperty("message").GetString() == "câu mới").Body;
        var history = body.GetProperty("history").EnumerateArray().ToList();
        history.Should().HaveCount(20);
        history[0].GetProperty("content").GetString().Should().Be("hỏi 10");
        history.Should().OnlyContain(h => h.GetProperty("content").GetString()!.Length <= 8000);
        history.Should().NotContain(h => h.GetProperty("content").GetString() == "câu mới");
        body.GetProperty("scope").GetProperty("tenant_id").GetGuid().Should().Be(ApiFactory.TenantA);
        body.GetProperty("scope").GetProperty("dataset_ids").EnumerateArray().Select(x => x.GetGuid())
            .Should().Equal(datasetId);
    }

    [DockerFact]
    public async Task Second_message_while_streaming_is_409()
    {
        var (datasetId, sessionId) = await SessionAsync();
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        factory.Agent.Script(datasetId, FakeAgent.Hang(started));
        using var cts = new CancellationTokenSource();

        var first = AnalysisApi.SendAsync(Admin, sessionId, "câu 1", cts.Token);
        await started.Task.WaitAsync(TimeSpan.FromSeconds(30));
        var (second, _) = await AnalysisApi.SendAsync(Admin, sessionId, "câu 2");

        second.StatusCode.Should().Be(HttpStatusCode.Conflict);
        second.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        cts.Cancel();
        await FluentActions.Awaiting(() => first).Should().ThrowAsync<OperationCanceledException>();
    }

    [DockerFact]
    public async Task Client_abort_marks_message_cancelled_and_unlocks_session()
    {
        var (datasetId, sessionId) = await SessionAsync();
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        factory.Agent.Script(datasetId, FakeAgent.Hang(started));
        using var cts = new CancellationTokenSource();

        var first = AnalysisApi.SendAsync(Admin, sessionId, "câu 1", cts.Token);
        await started.Task.WaitAsync(TimeSpan.FromSeconds(30));
        cts.Cancel();
        await FluentActions.Awaiting(() => first).Should().ThrowAsync<OperationCanceledException>();

        var status = AnalysisMessageStatus.Streaming;
        for (var i = 0; i < 50 && status == AnalysisMessageStatus.Streaming; i++)
        {
            await Task.Delay(100);
            status = (await AssistantAsync(sessionId)).Status;
        }
        status.Should().Be(AnalysisMessageStatus.Cancelled);

        factory.Agent.Script(datasetId, FakeAgent.Answer("tiếp"));
        (await AnalysisApi.SendAsync(Admin, sessionId, "câu 2")).Response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [DockerFact]
    public async Task Stalled_agent_stream_times_out_as_failed()
    {
        var (datasetId, sessionId) = await SessionAsync();
        factory.Agent.Script(datasetId, FakeAgent.Hang(new TaskCompletionSource()));
        await using var shortTimeout = factory.WithWebHostBuilder(b => b.UseSetting("Agent:StreamTimeout", "00:00:02"));
        var client = shortTimeout.CreateClient();
        foreach (var header in Admin.DefaultRequestHeaders)
            client.DefaultRequestHeaders.TryAddWithoutValidation(header.Key, header.Value);

        var (response, events) = await AnalysisApi.SendAsync(client, sessionId, "hỏi").WaitAsync(TimeSpan.FromSeconds(30));

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        events[^1].Event.Should().Be("error");
        events[^1].Data.GetProperty("code").GetString().Should().Be("TIMEOUT");
        var saved = await AssistantAsync(sessionId);
        saved.Status.Should().Be(AnalysisMessageStatus.Failed);
        saved.ErrorCode.Should().Be("TIMEOUT");
    }

    [DockerFact]
    public async Task Agent_stream_error_marks_failed()
    {
        var (datasetId, sessionId) = await SessionAsync();
        factory.Agent.Script(datasetId, FakeAgent.StreamError("LLM_ERROR"));

        var (response, events) = await AnalysisApi.SendAsync(Admin, sessionId, "hỏi");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        events[^1].Event.Should().Be("error");
        events[^1].Data.GetProperty("code").GetString().Should().Be("LLM_ERROR");
        var saved = await AssistantAsync(sessionId);
        saved.Status.Should().Be(AnalysisMessageStatus.Failed);
        saved.ErrorCode.Should().Be("LLM_ERROR");
    }

    [DockerFact]
    public async Task Agent_unreachable_fails_message_with_503()
    {
        var (datasetId, sessionId) = await SessionAsync();
        factory.Agent.Script(datasetId, FakeAgent.Unreachable());

        var (response, _) = await AnalysisApi.SendAsync(Admin, sessionId, "hỏi");

        response.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        var saved = await AssistantAsync(sessionId);
        saved.Status.Should().Be(AnalysisMessageStatus.Failed);
        saved.ErrorCode.Should().Be("AGENT_UNAVAILABLE");

        factory.Agent.Script(datasetId, FakeAgent.Answer("được rồi"));
        (await AnalysisApi.SendAsync(Admin, sessionId, "hỏi lại")).Response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [DockerFact]
    public async Task Deleted_dataset_returns_409_without_calling_agent()
    {
        var (datasetId, sessionId) = await SessionAsync();
        (await Admin.DeleteAsync($"/api/v1/datasets/{datasetId}")).EnsureSuccessStatusCode();

        var (response, _) = await AnalysisApi.SendAsync(Admin, sessionId, "hỏi");

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        factory.Agent.CallsFor(datasetId).Should().Be(0);
        (await AnalysisApi.MessagesAsync(Admin, sessionId)).Should().BeEmpty();
    }

    [DockerFact]
    public async Task Empty_or_too_long_question_is_400()
    {
        var (_, sessionId) = await SessionAsync();

        (await AnalysisApi.SendAsync(Admin, sessionId, "  ")).Response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await AnalysisApi.SendAsync(Admin, sessionId, new string('a', 2001))).Response.StatusCode
            .Should().Be(HttpStatusCode.BadRequest);
    }

    [AgentFact]
    public async Task Chat_with_real_agent()
    {
        var (_, sessionId) = await SessionAsync();
        await using var agent = await AgentContainer.StartAsync(factory.AgentConnectionString);
        await using var real = factory.WithWebHostBuilder(b =>
        {
            b.UseSetting("Agent:BaseUrl", agent.BaseAddress.ToString());
            b.ConfigureTestServices(s => s.AddHttpClient<IAiAgentClient, AiAgentClient>()
                .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler()));
        });
        var client = real.CreateClient();
        foreach (var header in Admin.DefaultRequestHeaders)
            client.DefaultRequestHeaders.TryAddWithoutValidation(header.Key, header.Value);

        var (response, events) = await AnalysisApi.SendAsync(client, sessionId, "Có bao nhiêu đơn?");

        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        events[^1].Event.Should().Be("done", string.Join(", ", events.Select(e => $"{e.Event}:{e.Data}")));
        events[^1].Data.GetProperty("answer").GetString().Should().StartWith("Theo dữ liệu");
        (await AssistantAsync(sessionId)).Status.Should().Be(AnalysisMessageStatus.Completed);
    }
}
