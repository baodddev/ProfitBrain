using System.IO.Compression;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.Infrastructure.Datasets.Files;

internal static class XlsxSafety
{
    /// <summary>Chặn zip bomb: tổng dung lượng giải nén (khai báo trong ZIP) không vượt giới hạn.</summary>
    public static void EnsureWithinLimits(string path, long maxUncompressedBytes = DatasetLimits.MaxUncompressedXlsxBytes)
    {
        try
        {
            using var zip = ZipFile.OpenRead(path);
            long total = 0;
            foreach (var entry in zip.Entries)
            {
                total += entry.Length;
                if (total > maxUncompressedBytes)
                    throw new InvalidDatasetFileException("File Excel khi giải nén quá lớn, không thể xử lý.");
            }
        }
        catch (InvalidDataException)
        {
            throw new InvalidDatasetFileException("File Excel bị hỏng hoặc không đúng định dạng .xlsx.");
        }
    }
}
