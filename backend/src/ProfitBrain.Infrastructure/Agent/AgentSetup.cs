using System.Net.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Http.Resilience;
using Polly;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Agent;

public sealed class AgentOptions
{
    public const string SectionName = "Agent";

    /// <summary>URL nội bộ của agent, vd. http://agent:8000 (compose) hoặc http://localhost:8000 (dev).</summary>
    public string BaseUrl { get; set; } = string.Empty;

    /// <summary>Shared secret, khớp AGENT_API_KEY của agent.</summary>
    public string ApiKey { get; set; } = string.Empty;

    /// <summary>Thời gian tối đa của cả luồng SSE (agent tự dừng sau ~90 giây + 1 lượt LLM).</summary>
    public TimeSpan StreamTimeout { get; set; } = TimeSpan.FromMinutes(4);
}

public static class AgentSetup
{
    public static IServiceCollection AddAiAgent(this IServiceCollection services, IConfiguration configuration)
    {
        var options = configuration.GetSection(AgentOptions.SectionName).Get<AgentOptions>() ?? new AgentOptions();
        if (string.IsNullOrWhiteSpace(options.BaseUrl) || string.IsNullOrWhiteSpace(options.ApiKey))
            throw new InvalidOperationException("Thiếu cấu hình Agent:BaseUrl hoặc Agent:ApiKey.");

        services.Configure<AgentOptions>(configuration.GetSection(AgentOptions.SectionName));

        // Chỉ lỗi kết nối mới retry/đếm vào circuit breaker: chưa có byte nào của luồng SSE nên gửi lại an toàn.
        var connectionFailure = new PredicateBuilder<HttpResponseMessage>().Handle<HttpRequestException>();

        services.AddTransient<AgentTraceHandler>();
        services.AddHttpClient<IAiAgentClient, AiAgentClient>(client =>
            {
                client.BaseAddress = new Uri(options.BaseUrl.TrimEnd('/') + "/");
                client.DefaultRequestHeaders.Add("X-API-Key", options.ApiKey);
                // /report mất tới ~30 giây; với chat chỉ tính tới khi nhận header, luồng SSE dùng StreamTimeout.
                client.Timeout = TimeSpan.FromMinutes(2);
            })
            .AddHttpMessageHandler<AgentTraceHandler>()
            .AddResilienceHandler("agent", pipeline => pipeline
                .AddRetry(new HttpRetryStrategyOptions
                {
                    MaxRetryAttempts = 2,
                    Delay = TimeSpan.FromMilliseconds(500),
                    BackoffType = DelayBackoffType.Exponential,
                    ShouldHandle = connectionFailure
                })
                .AddCircuitBreaker(new HttpCircuitBreakerStrategyOptions
                {
                    FailureRatio = 1.0,
                    MinimumThroughput = 5,
                    SamplingDuration = TimeSpan.FromSeconds(30),
                    BreakDuration = TimeSpan.FromSeconds(15),
                    ShouldHandle = connectionFailure
                }));

        services.AddHealthChecks().AddCheck<AgentHealthCheck>("agent", tags: ["ready"]);
        return services;
    }
}

internal sealed class AgentHealthCheck(IAiAgentClient agent) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default) =>
        await agent.IsHealthyAsync(ct) ? HealthCheckResult.Healthy() : HealthCheckResult.Unhealthy("AI Agent không phản hồi /health");
}
