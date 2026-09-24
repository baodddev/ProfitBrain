using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using ProfitBrain.Infrastructure;
using ProfitBrain.Infrastructure.Datasets;
using ProfitBrain.Infrastructure.Storage;

namespace ProfitBrain.IntegrationTests.Support;

/// <summary>Worker thật (cùng cách đăng ký với ProfitBrain.Worker) chạy cạnh API trong test.</summary>
public sealed class WorkerHost(IHost host) : IAsyncDisposable
{
    public IServiceProvider Services => host.Services;

    public static async Task<WorkerHost> StartAsync(IReadOnlyDictionary<string, string?> settings)
    {
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings { EnvironmentName = "Testing" });
        builder.Configuration.AddInMemoryCollection(settings);
        builder.Services
            .AddInfrastructure(builder.Configuration)
            .AddBlobStorage(builder.Configuration)
            .AddDatasetWorker(builder.Configuration);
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
