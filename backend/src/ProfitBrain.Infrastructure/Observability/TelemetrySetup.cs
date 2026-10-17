using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using OpenTelemetry.Exporter;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace ProfitBrain.Infrastructure.Observability;

public static class TelemetrySetup
{
    public const string OtlpEndpointKey = "OpenTelemetry:OtlpEndpoint";

    /// <summary>
    /// Tracing cho HttpClient, Npgsql và MassTransit; xuất OTLP (vd. Seq <c>/ingest/otlp/v1/traces</c>) khi có
    /// <c>OpenTelemetry:OtlpEndpoint</c>. Không có endpoint thì vẫn tạo Activity để truyền traceparent sang agent.
    /// </summary>
    public static IServiceCollection AddTelemetry(this IServiceCollection services, IConfiguration configuration,
        string serviceName, Action<TracerProviderBuilder>? configure = null)
    {
        var endpoint = configuration[OtlpEndpointKey];
        services.AddOpenTelemetry()
            .ConfigureResource(r => r.AddService(serviceName))
            .WithTracing(tracing =>
            {
                tracing.AddHttpClientInstrumentation().AddNpgsql().AddSource("MassTransit");
                configure?.Invoke(tracing);
                if (!string.IsNullOrWhiteSpace(endpoint))
                    tracing.AddOtlpExporter(o =>
                    {
                        o.Endpoint = new Uri(endpoint);
                        o.Protocol = OtlpExportProtocol.HttpProtobuf;
                    });
            });
        return services;
    }
}
