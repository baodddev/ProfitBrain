using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;
using Npgsql;

namespace ProfitBrain.IntegrationTests.Support;

/// <summary>
/// AI Agent thật (thư mục agent/ của repo) chạy bằng LLM giả, kết nối Postgres của test bằng role agent.
/// Image build từ Dockerfile của repo agent; lần đầu mất vài phút, các lần sau Docker dùng cache.
/// </summary>
public sealed class AgentContainer : IAsyncDisposable
{
    public const string ApiKey = "test-key";

    /// <summary>Mặc định là thư mục agent/ cạnh backend/; đổi bằng biến môi trường PROFITBRAIN_AGENT_REPO.</summary>
    public static string RepoPath { get; } = Environment.GetEnvironmentVariable("PROFITBRAIN_AGENT_REPO")
        ?? Path.GetFullPath(Path.Combine(CommonDirectoryPath.GetSolutionDirectory().DirectoryPath, "..", "agent"));

    public static bool IsAvailable => Docker.IsAvailable && File.Exists(Path.Combine(RepoPath, "Dockerfile"));

    // Build một lần cho cả lượt chạy: nhiều lớp test build song song sẽ giành nhau file tar tạm của Testcontainers.
    private static readonly Lazy<Task<string>> Image = new(async () =>
    {
        var image = new ImageFromDockerfileBuilder()
            .WithDockerfileDirectory(RepoPath)
            .WithDockerfile("Dockerfile")
            .WithName("profitbrain-agent-test:latest")
            .WithCleanUp(false)
            .Build();
        await image.CreateAsync();
        return image.FullName;
    });

    private readonly IContainer _container;

    private AgentContainer(IContainer container, HttpClient client)
    {
        _container = container;
        Client = client;
    }

    public HttpClient Client { get; }

    public Uri BaseAddress => Client.BaseAddress!;

    /// <param name="agentConnectionString">Connection string Npgsql của role agent, host/port như máy chạy test.</param>
    public static async Task<AgentContainer> StartAsync(string agentConnectionString)
    {
        var imageName = await Image.Value;
        var db = new NpgsqlConnectionStringBuilder(agentConnectionString);
        // Container agent gọi về cổng Postgres đã map ra host (host-gateway chạy cả trên Docker Desktop lẫn Linux).
        var databaseUrl = $"postgresql+psycopg://{Uri.EscapeDataString(db.Username!)}:{Uri.EscapeDataString(db.Password!)}" +
                          $"@host.docker.internal:{db.Port}/{db.Database}";
        var container = new ContainerBuilder(imageName)
            .WithPortBinding(8000, true)
            .WithExtraHost("host.docker.internal", "host-gateway")
            .WithEnvironment("DATABASE_URL", databaseUrl)
            .WithEnvironment("ALLOWED_TABLES", "fact_sales")
            .WithEnvironment("LLM_PROVIDER", "fake")
            .WithEnvironment("AGENT_API_KEY", ApiKey)
            .WithWaitStrategy(Wait.ForUnixContainer().UntilHttpRequestIsSucceeded(r => r.ForPath("/health").ForPort(8000)))
            .Build();
        await container.StartAsync();

        var client = new HttpClient { BaseAddress = new Uri($"http://{container.Hostname}:{container.GetMappedPublicPort(8000)}") };
        client.DefaultRequestHeaders.Add("X-API-Key", ApiKey);
        return new AgentContainer(container, client);
    }

    /// <summary>Đọc một file trong container agent (thư mục làm việc của image là /srv).</summary>
    public Task<byte[]> ReadFileAsync(string path) => _container.ReadFileAsync(path);

    public async ValueTask DisposeAsync()
    {
        Client.Dispose();
        await _container.DisposeAsync();
    }
}

/// <summary>Bỏ qua khi không có Docker hoặc chưa init submodule agent/ (không thấy agent/Dockerfile).</summary>
public sealed class AgentFactAttribute : FactAttribute
{
    public AgentFactAttribute()
    {
        if (!AgentContainer.IsAvailable)
            Skip = "Cần Docker và submodule agent/ (git submodule update --init), hoặc PROFITBRAIN_AGENT_REPO.";
    }
}

public sealed class AgentTheoryAttribute : TheoryAttribute
{
    public AgentTheoryAttribute()
    {
        if (!AgentContainer.IsAvailable)
            Skip = "Cần Docker và submodule agent/ (git submodule update --init), hoặc PROFITBRAIN_AGENT_REPO.";
    }
}
