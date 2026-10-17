namespace ProfitBrain.Application.Analysis;

/// <summary>Hạn mức token AI mỗi tenant mỗi ngày (giờ Việt Nam).</summary>
public sealed class QuotaOptions
{
    public const string SectionName = "Quota";

    public long DailyTokensPerTenant { get; set; } = 200_000;
}
