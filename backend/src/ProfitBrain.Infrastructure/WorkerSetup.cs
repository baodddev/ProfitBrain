using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Infrastructure.Agent;
using ProfitBrain.Infrastructure.Alerts;
using ProfitBrain.Infrastructure.Datasets;
using ProfitBrain.Infrastructure.Datasets.Consumers;
using ProfitBrain.Infrastructure.Datasets.Files;
using ProfitBrain.Infrastructure.Messaging;
using ProfitBrain.Infrastructure.Observability;
using ProfitBrain.Infrastructure.Reports;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.Infrastructure;

public static class WorkerSetup
{
    /// <summary>Service của Worker: tenant theo message, xử lý dataset, báo cáo AI (gọi agent), cảnh báo KPI, mọi consumer.</summary>
    public static IServiceCollection AddWorker(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<MessageTenantContext>();
        services.AddScoped<ITenantContext>(sp => sp.GetRequiredService<MessageTenantContext>());
        services.AddSingleton<ITabularFileReaderFactory, TabularFileReaderFactory>();
        services.AddScoped<FactSalesBulkWriter>();
        services.AddAiAgent(configuration);
        // Ở đây (không ở Program.cs của Worker) để host Worker trong test cũng có tracing như chạy thật.
        services.AddTelemetry(configuration, "ProfitBrain.Worker");
        services.Configure<AlertOptions>(configuration.GetSection(AlertOptions.SectionName));
        services.AddSingleton<AlertScheduler>();
        services.AddHostedService(sp => sp.GetRequiredService<AlertScheduler>());

        services.AddMessaging(configuration, x =>
        {
            x.AddConsumer<DatasetUploadedConsumer>();
            x.AddConsumer<DatasetImportRequestedConsumer>();
            x.AddConsumer<DatasetFaultConsumer>();
            x.AddConsumer<DatasetDeletedConsumer>();
            x.AddConsumer<ReportGenerationConsumer>();
            x.AddConsumer<ReportFaultConsumer>();
            x.AddConsumer<AlertEvaluationConsumer>();
        });
        return services;
    }
}
