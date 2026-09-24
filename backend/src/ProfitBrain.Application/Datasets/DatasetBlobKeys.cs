using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets;

/// <summary>Key blob do server sinh (không dùng tên file người dùng → không có path traversal).</summary>
public static class DatasetBlobKeys
{
    public static string DatasetPrefix(Guid tenantId, Guid datasetId) => $"tenants/{tenantId}/datasets/{datasetId}/";

    public static string Version(Guid tenantId, Guid datasetId, Guid versionId, DatasetFileFormat format) =>
        $"{DatasetPrefix(tenantId, datasetId)}{versionId}.{(format == DatasetFileFormat.Csv ? "csv" : "xlsx")}";

    public static string ContentType(DatasetFileFormat format) => format == DatasetFileFormat.Csv
        ? "text/csv"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
}
