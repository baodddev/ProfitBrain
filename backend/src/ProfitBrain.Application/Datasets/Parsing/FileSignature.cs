using System.Buffers;
using System.Text.Unicode;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>Xác định định dạng theo đuôi file + magic bytes của phần đầu file (không tin đuôi file đơn thuần).</summary>
public static class FileSignature
{
    public const int HeadLength = 8192;

    private static ReadOnlySpan<byte> ZipSignature => [0x50, 0x4B, 0x03, 0x04];

    public static DatasetFileFormat? Detect(string fileName, ReadOnlySpan<byte> head) =>
        Path.GetExtension(fileName).ToLowerInvariant() switch
        {
            ".xlsx" when head.StartsWith(ZipSignature) => DatasetFileFormat.Xlsx,
            ".csv" when LooksLikeUtf8Text(head) => DatasetFileFormat.Csv,
            _ => null
        };

    private static bool LooksLikeUtf8Text(ReadOnlySpan<byte> head)
    {
        if (head.IsEmpty || head.Contains((byte)0))
            return false;

        // isFinalBlock: false → ký tự bị cắt ngang ở cuối phần đầu file (NeedMoreData) vẫn hợp lệ.
        var buffer = ArrayPool<char>.Shared.Rent(head.Length);
        try
        {
            var status = Utf8.ToUtf16(head, buffer, out _, out _, replaceInvalidSequences: false, isFinalBlock: false);
            return status is OperationStatus.Done or OperationStatus.NeedMoreData;
        }
        finally
        {
            ArrayPool<char>.Shared.Return(buffer);
        }
    }
}
