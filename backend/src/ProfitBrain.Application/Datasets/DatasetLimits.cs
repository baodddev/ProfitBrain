namespace ProfitBrain.Application.Datasets;

public static class DatasetLimits
{
    public const long MaxFileBytes = 50L * 1024 * 1024;
    public const int MaxRows = 1_000_000;
    public const int MaxColumns = 200;
    public const int MaxCellLength = 500;
    public const int MaxStoredErrors = 1000;
    public const int SampleRows = 20;
    public const int KeepReadyVersions = 3;
    public const long MaxUncompressedXlsxBytes = 500L * 1024 * 1024;
}
