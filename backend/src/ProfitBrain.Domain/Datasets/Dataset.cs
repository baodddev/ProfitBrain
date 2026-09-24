using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Datasets;

public class Dataset : ITenantOwned
{
    public const string UploadSource = "Upload";

    private Dataset() { }

    public Dataset(Guid tenantId, string name, string? description, Guid createdBy, DateTimeOffset now)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        Id = Guid.NewGuid();
        TenantId = tenantId;
        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        SourceType = UploadSource;
        CreatedBy = createdBy;
        CreatedAt = now;
        UpdatedAt = now;
    }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public string Name { get; private set; } = null!;
    public string? Description { get; private set; }
    public string SourceType { get; private set; } = null!;
    public DatasetSchema? Schema { get; private set; }
    public Guid? CurrentVersionId { get; private set; }
    public Guid CreatedBy { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset UpdatedAt { get; private set; }
    public DateTimeOffset? DeletedAt { get; private set; }

    public void UpdateSchema(DatasetSchema schema, DateTimeOffset now)
    {
        Schema = schema;
        UpdatedAt = now;
    }

    public void SetCurrentVersion(Guid versionId, DateTimeOffset now)
    {
        CurrentVersionId = versionId;
        UpdatedAt = now;
    }

    public void Delete(DateTimeOffset now)
    {
        DeletedAt ??= now;
        UpdatedAt = now;
    }
}
