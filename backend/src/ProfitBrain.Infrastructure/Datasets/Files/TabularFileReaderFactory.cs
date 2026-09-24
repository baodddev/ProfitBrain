using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Infrastructure.Datasets.Files;

internal sealed class TabularFileReaderFactory : ITabularFileReaderFactory
{
    public ITabularFileReader Open(string path, DatasetFileFormat format) => format switch
    {
        DatasetFileFormat.Csv => new CsvTabularFileReader(path),
        DatasetFileFormat.Xlsx => new XlsxTabularFileReader(path),
        _ => throw new ArgumentOutOfRangeException(nameof(format), format, null)
    };
}
