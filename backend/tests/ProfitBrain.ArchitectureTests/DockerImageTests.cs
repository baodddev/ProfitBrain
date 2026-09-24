namespace ProfitBrain.ArchitectureTests;

/// <summary>
/// Image runtime phải có ICU: parse ngày/số theo culture vi-VN. Image "chiseled" thường chạy globalization-invariant,
/// khi đó CultureInfo("vi-VN") ném lỗi và mọi lần import đều thất bại.
/// </summary>
public class DockerImageTests
{
    [Theory]
    [InlineData("ProfitBrain.Api")]
    [InlineData("ProfitBrain.Identity")]
    [InlineData("ProfitBrain.Worker")]
    public void Runtime_image_includes_icu(string project)
    {
        var dockerfile = File.ReadAllLines(Path.Combine(BackendRoot(), "src", project, "Dockerfile"));

        var runtime = dockerfile.Last(l => l.StartsWith("FROM ", StringComparison.OrdinalIgnoreCase));

        runtime.Should().Contain("chiseled-extra", "bản chiseled thường không có ICU");
    }

    private static string BackendRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "ProfitBrain.sln")))
            dir = dir.Parent;
        return dir?.FullName ?? throw new DirectoryNotFoundException("Không tìm thấy ProfitBrain.sln");
    }
}
