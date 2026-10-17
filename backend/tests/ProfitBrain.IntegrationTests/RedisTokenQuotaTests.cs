using Microsoft.Extensions.Logging.Abstractions;
using ProfitBrain.Infrastructure.Quota;
using StackExchange.Redis;
using ProfitBrain.IntegrationTests.Support;
using Testcontainers.Redis;

namespace ProfitBrain.IntegrationTests;

public class RedisTokenQuotaTests
{
    private static readonly DateOnly Day = new(2026, 10, 17);

    [DockerFact]
    public async Task Adds_and_reads_per_tenant_and_day()
    {
        await using var redis = new RedisBuilder("redis:7-alpine").Build();
        await redis.StartAsync();
        using var mux = await ConnectionMultiplexer.ConnectAsync(redis.GetConnectionString());
        var quota = new RedisTokenQuota(mux, NullLogger<RedisTokenQuota>.Instance);
        var tenant = Guid.NewGuid();

        await quota.AddAsync(tenant, Day, 50, CancellationToken.None);
        await quota.AddAsync(tenant, Day, 50, CancellationToken.None);

        (await quota.GetUsedAsync(tenant, Day, CancellationToken.None)).Should().Be(100);
        (await quota.GetUsedAsync(Guid.NewGuid(), Day, CancellationToken.None)).Should().Be(0);
        (await quota.GetUsedAsync(tenant, Day.AddDays(1), CancellationToken.None)).Should().Be(0);
        var ttl = await mux.GetDatabase().KeyTimeToLiveAsync($"profitbrain:quota:{tenant:N}:20261017");
        ttl.Should().NotBeNull();
        ttl!.Value.Should().BeGreaterThan(TimeSpan.Zero).And.BeLessThanOrEqualTo(TimeSpan.FromHours(48));
    }

    /// <summary>Kết nối như production (timeout mặc định): Redis chết thì mỗi lệnh phải thất bại ngay, không chờ backlog.</summary>
    [Fact]
    public async Task Production_connection_fails_fast_when_redis_is_down()
    {
        using var mux = await RedisTokenQuota.ConnectAsync("localhost:1");
        var quota = new RedisTokenQuota(mux, NullLogger<RedisTokenQuota>.Instance);
        var watch = System.Diagnostics.Stopwatch.StartNew();

        (await quota.GetUsedAsync(Guid.NewGuid(), Day, CancellationToken.None)).Should().Be(0);
        await quota.AddAsync(Guid.NewGuid(), Day, 10, CancellationToken.None);

        watch.Elapsed.Should().BeLessThan(TimeSpan.FromSeconds(1.5), "mỗi lượt chat gọi cả hai lệnh");
    }

    [Fact]
    public async Task RedisTokenQuota_unreachable_fails_open()
    {
        using var mux = await ConnectionMultiplexer.ConnectAsync("localhost:1,abortConnect=false,connectTimeout=200,syncTimeout=500,asyncTimeout=500");
        var quota = new RedisTokenQuota(mux, NullLogger<RedisTokenQuota>.Instance);

        (await quota.GetUsedAsync(Guid.NewGuid(), Day, CancellationToken.None)).Should().Be(0);
        await quota.Invoking(q => q.AddAsync(Guid.NewGuid(), Day, 10, CancellationToken.None)).Should().NotThrowAsync();
    }
}
