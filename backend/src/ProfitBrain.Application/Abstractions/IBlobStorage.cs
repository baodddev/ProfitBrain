namespace ProfitBrain.Application.Abstractions;

/// <summary>Lưu file (MinIO/S3). Key do server sinh, không bao giờ lấy từ tên file người dùng gửi.</summary>
public interface IBlobStorage
{
    Task UploadAsync(string key, Stream content, string contentType, CancellationToken cancellationToken = default);

    /// <summary>Stream đọc nội dung; caller phải dispose.</summary>
    Task<Stream> OpenReadAsync(string key, CancellationToken cancellationToken = default);

    Task DeleteAsync(string key, CancellationToken cancellationToken = default);

    Task DeletePrefixAsync(string prefix, CancellationToken cancellationToken = default);
}
