using Amazon.S3;
using Amazon.S3.Util;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace ProfitBrain.Infrastructure.Storage;

/// <summary>Dev/test: tạo bucket nếu chưa có. Production tạo bucket bằng hạ tầng (IaC).</summary>
internal sealed class BucketInitializer(IAmazonS3 s3, IOptions<StorageOptions> options) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (!await AmazonS3Util.DoesS3BucketExistV2Async(s3, options.Value.Bucket))
            await s3.PutBucketAsync(options.Value.Bucket, cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
