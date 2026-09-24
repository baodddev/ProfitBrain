using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>Đọc file bảng theo từng dòng (stream), không nạp cả file vào bộ nhớ.</summary>
public interface ITabularFileReader : IDisposable
{
    IReadOnlyList<string> Headers { get; }

    /// <summary>Sang dòng dữ liệu kế tiếp; false khi hết file.</summary>
    bool Read();

    /// <summary>Giá trị các ô của dòng hiện tại: string, double, DateTime, bool hoặc null.</summary>
    IReadOnlyList<object?> Current { get; }

    /// <summary>Số dòng trong file (dòng tiêu đề = 1), dùng cho báo cáo lỗi.</summary>
    int RowNumber { get; }
}

public interface ITabularFileReaderFactory
{
    /// <exception cref="InvalidDatasetFileException">File hỏng, sai cấu trúc hoặc vượt giới hạn an toàn.</exception>
    ITabularFileReader Open(string path, DatasetFileFormat format);
}
