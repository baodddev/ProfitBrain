namespace ProfitBrain.Domain.Tenants;

public enum TenantPlan
{
    Free,
    Pro,
    Enterprise
}

public class Tenant
{
    private Tenant() { }

    public Tenant(Guid id, string name, TenantPlan plan, DateTimeOffset createdAt)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        Id = id;
        Name = name.Trim();
        Plan = plan;
        CreatedAt = createdAt;
    }

    public Guid Id { get; private set; }
    public string Name { get; private set; } = null!;
    public TenantPlan Plan { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
}
