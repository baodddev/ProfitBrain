using MassTransit;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ProfitBrain.Infrastructure;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Infrastructure.Agent;
using ProfitBrain.Infrastructure.Storage;

namespace ProfitBrain.IntegrationTests.Support;

/// <summary>Worker thật (cùng cách đăng ký với ProfitBrain.Worker) chạy cạnh API trong test.</summary>
public sealed class WorkerHost(IHost host) : IAsyncDisposable
{
    public IServiceProvider Services => host.Services;

    public static async Task<WorkerHost> StartAsync(IReadOnlyDictionary<string, string?> settings, FakeAgent agent)
    {
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings { EnvironmentName = "Testing" });
        builder.Configuration.AddInMemoryCollection(settings);
        builder.Services
            .AddInfrastructure(builder.Configuration)
            .AddBlobStorage(builder.Configuration)
            .AddWorker(builder.Configuration);
        builder.Services.AddHttpClient<IAiAgentClient, AiAgentClient>().ConfigurePrimaryHttpMessageHandler(() => agent);
        // Chờ bus bind xong queue: API publish trước lúc đó thì message rơi mất và version kẹt ở Pending.
        builder.Services.Configure<MassTransitHostOptions>(o =>
        {
            o.WaitUntilStarted = true;
            o.StartTimeout = TimeSpan.FromMinutes(1);
        });
        var host = builder.Build();
        await host.StartAsync();
        return new WorkerHost(host);
    }

    public async ValueTask DisposeAsync()
    {
        await host.StopAsync();
        host.Dispose();
    }
}
