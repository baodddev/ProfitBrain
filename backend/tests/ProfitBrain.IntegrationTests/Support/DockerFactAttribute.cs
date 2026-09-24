namespace ProfitBrain.IntegrationTests.Support;

/// <summary>Bỏ qua test khi máy không có Docker (Testcontainers cần Docker). CI luôn có Docker.</summary>
public sealed class DockerFactAttribute : FactAttribute
{
    public DockerFactAttribute()
    {
        if (!Docker.IsAvailable)
            Skip = "Cần Docker để chạy Testcontainers.";
    }
}

public static class Docker
{
    public static bool IsAvailable { get; } = Detect();

    private static bool Detect()
    {
        if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("DOCKER_HOST")))
            return true;

        if (OperatingSystem.IsWindows())
        {
            try
            {
                return Directory.GetFiles(@"\\.\pipe\")
                    .Any(p => p.EndsWith("docker_engine", StringComparison.OrdinalIgnoreCase));
            }
            catch (IOException)
            {
                return false;
            }
        }

        return File.Exists("/var/run/docker.sock");
    }
}
