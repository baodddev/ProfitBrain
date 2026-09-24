using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Datasets.Files;

/// <summary>
/// Tải blob về file tạm: ExcelDataReader cần stream seek được, và đọc từ đĩa không giữ kết nối S3 suốt lúc import.
/// Dispose sẽ xóa file.
/// </summary>
internal sealed class TempFile : IAsyncDisposable
{
    private TempFile(string path) => Path = path;

    public string Path { get; }

    public static async Task<TempFile> DownloadAsync(IBlobStorage blobs, string key, CancellationToken cancellationToken)
    {
        var file = new TempFile(System.IO.Path.Combine(System.IO.Path.GetTempPath(), $"profitbrain-{Guid.NewGuid():N}.tmp"));
        try
        {
            await using var source = await blobs.OpenReadAsync(key, cancellationToken);
            await using var target = File.Create(file.Path);
            await source.CopyToAsync(target, cancellationToken);
            return file;
        }
        catch
        {
            await file.DisposeAsync();
            throw;
        }
    }

    public ValueTask DisposeAsync()
    {
        try
        {
            File.Delete(Path);
        }
        catch (IOException)
        {
            // File tạm bị khóa hoặc đã mất: bỏ qua, hệ điều hành sẽ dọn thư mục tạm.
        }
        return ValueTask.CompletedTask;
    }
}
