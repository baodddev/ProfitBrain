using MassTransit;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.Infrastructure.Reports;

namespace ProfitBrain.Infrastructure.Messaging;

public static class MessagingSetup
{
    private static readonly int[] DefaultRetryIntervalsMs = [1_000, 5_000, 15_000];

    private static readonly string ReportEndpoint =
        KebabCaseEndpointNameFormatter.Instance.Consumer<ReportGenerationConsumer>();

    /// <summary>
    /// MassTransit + RabbitMQ + EF Outbox. Api chỉ publish; Worker truyền thêm consumer.
    /// Mỗi consumer chạy trong transaction của outbox/inbox: retry → outbox → gắn tenant → consumer.
    /// </summary>
    public static IServiceCollection AddMessaging(this IServiceCollection services, IConfiguration configuration,
        Action<IBusRegistrationConfigurator>? configureConsumers = null)
    {
        var rabbit = configuration.GetSection(RabbitMqOptions.SectionName).Get<RabbitMqOptions>() ?? new RabbitMqOptions();
        var retry = (configuration.GetSection(MessagingOptions.SectionName).Get<MessagingOptions>()?.RetryIntervalsMs
                     ?? DefaultRetryIntervalsMs).Select(ms => TimeSpan.FromMilliseconds(ms)).ToArray();

        services.AddMassTransit(x =>
        {
            x.SetKebabCaseEndpointNameFormatter();
            x.ConfigureHealthCheckOptions(o =>
            {
                o.Name = "rabbitmq";
                o.Tags.Add("ready");
            });

            x.AddEntityFrameworkOutbox<AppDbContext>(o =>
            {
                o.UsePostgres();
                o.UseBusOutbox();
            });

            x.AddConfigureEndpointsCallback((context, name, endpoint) =>
            {
                endpoint.UseMessageRetry(r => r.Intervals(retry).Ignore<AgentRejectedException>());
                // Consumer báo cáo chờ agent 5–30 giây: không bọc trong transaction outbox/inbox để khỏi giữ kết nối DB
                // suốt thời gian đó; tự idempotent bằng trạng thái Pending + xmin của reports.
                if (name != ReportEndpoint)
                    endpoint.UseEntityFrameworkOutbox<AppDbContext>(context);
                endpoint.UseConsumeFilter(typeof(TenantConsumeFilter<>), context);
            });

            configureConsumers?.Invoke(x);

            x.UsingRabbitMq((context, cfg) =>
            {
                cfg.Host(rabbit.Host, rabbit.Port, rabbit.VirtualHost, h =>
                {
                    h.Username(rabbit.Username);
                    h.Password(rabbit.Password);
                });
                cfg.ConfigureEndpoints(context);
            });
        });

        services.AddScoped<IEventPublisher, MassTransitEventPublisher>();
        return services;
    }
}
