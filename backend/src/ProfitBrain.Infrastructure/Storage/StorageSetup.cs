using Amazon;
using Amazon.Runtime;
using Amazon.S3;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Storage;

public static class StorageSetup
{
    public static IServiceCollection AddBlobStorage(this IServiceCollection services, IConfiguration configuration)
    {
        var section = configuration.GetSection(StorageOptions.SectionName);
        services.Configure<StorageOptions>(section);

        services.AddSingleton<IAmazonS3>(sp =>
        {
            var o = sp.GetRequiredService<IOptions<StorageOptions>>().Value;
            var config = new AmazonS3Config
            {
                ForcePathStyle = o.ForcePathStyle,
                // MinIO chưa hỗ trợ đủ checksum mặc định mới của AWS SDK v4 → chỉ tính khi bắt buộc.
                RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
                ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED
            };
            if (string.IsNullOrWhiteSpace(o.ServiceUrl))
            {
                config.RegionEndpoint = RegionEndpoint.GetBySystemName(o.Region);
            }
            else
            {
                config.ServiceURL = o.ServiceUrl;
                config.AuthenticationRegion = o.Region;
            }
            return new AmazonS3Client(new BasicAWSCredentials(o.AccessKey, o.SecretKey), config);
        });
        services.AddSingleton<IBlobStorage, S3BlobStorage>();

        if (section.GetValue<bool>(nameof(StorageOptions.EnsureBucket)))
            services.AddHostedService<BucketInitializer>();

        services.AddHealthChecks().AddCheck<S3HealthCheck>("storage", tags: ["ready"]);
        return services;
    }
}
