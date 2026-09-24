namespace ProfitBrain.Domain.Datasets;

public enum DatasetFileFormat
{
    Csv,
    Xlsx
}

public enum DatasetVersionStatus : short
{
    Pending = 0,
    Analyzing = 1,
    AwaitingMapping = 2,
    Importing = 3,
    Ready = 4,
    Failed = 5
}
