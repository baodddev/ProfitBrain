namespace ProfitBrain.Identity.Seed;

public static class ClientIds
{
    public const string Spa = "profitbrain-spa";
    public const string AiAgent = "profitbrain-ai-agent";
    public const string Worker = "profitbrain-worker";
}

public static class ApiScopes
{
    public const string Api = "api";
    public const string Analysis = "analysis";
    public const string ApiSystem = "api.system";
    public const string InternalData = "internal.data";
}

public static class ApiResources
{
    public const string Api = "profitbrain-api";
    public const string Internal = "profitbrain-internal";
}

/// <summary>Cấu hình client OAuth (mục 10.2). Secret lấy từ biến môi trường / Vault ở production.</summary>
public sealed class ClientOptions
{
    public const string SectionName = "Clients";

    public SpaClientOptions Spa { get; set; } = new();
    public ConfidentialClientOptions Worker { get; set; } = new();
    public ConfidentialClientOptions AiAgent { get; set; } = new();
}

public sealed class SpaClientOptions
{
    public string[] RedirectUris { get; set; } = [];
    public string[] PostLogoutRedirectUris { get; set; } = [];
}

public sealed class ConfidentialClientOptions
{
    public string? Secret { get; set; }
}

public sealed class DevSeedOptions
{
    public const string SectionName = "Seed";

    public bool Enabled { get; set; }
    public string TenantName { get; set; } = "Demo Company";
    public string AdminEmail { get; set; } = string.Empty;
    public string AdminPassword { get; set; } = string.Empty;
}
