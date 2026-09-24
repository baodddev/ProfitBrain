namespace ProfitBrain.Infrastructure.Storage;

public sealed class StorageOptions
{
    public const string SectionName = "Storage";

    /// <summary>Endpoint S3-compatible (MinIO: http://localhost:9000). Để trống → AWS S3 theo <see cref="Region"/>.</summary>
    public string ServiceUrl { get; set; } = string.Empty;
    public string Region { get; set; } = "us-east-1";
    public string Bucket { get; set; } = "profitbrain-datasets";
    public string AccessKey { get; set; } = string.Empty;
    public string SecretKey { get; set; } = string.Empty;
    public bool ForcePathStyle { get; set; } = true;

    /// <summary>Tự tạo bucket khi khởi động (Development/test).</summary>
    public bool EnsureBucket { get; set; }
}
