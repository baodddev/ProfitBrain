using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Infrastructure.Datasets.Consumers;
using ProfitBrain.Infrastructure.Datasets.Files;
using ProfitBrain.Infrastructure.Messaging;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.Infrastructure.Datasets;

public static class DatasetWorkerSetup
{
    /// <summary>Service của Worker xử lý dataset: tenant theo message, reader file, consumer.</summary>
    public static IServiceCollection AddDatasetWorker(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<MessageTenantContext>();
        services.AddScoped<ITenantContext>(sp => sp.GetRequiredService<MessageTenantContext>());
        services.AddSingleton<ITabularFileReaderFactory, TabularFileReaderFactory>();
        services.AddScoped<FactSalesBulkWriter>();

        services.AddMessaging(configuration, x =>
        {
            x.AddConsumer<DatasetUploadedConsumer>();
            x.AddConsumer<DatasetImportRequestedConsumer>();
            x.AddConsumer<DatasetFaultConsumer>();
            x.AddConsumer<DatasetDeletedConsumer>();
        });
        return services;
    }
}
