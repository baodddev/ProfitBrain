using Microsoft.Extensions.Logging;
using ProfitBrain.Application.Abstractions;
using StackExchange.Redis;

namespace ProfitBrain.Infrastructure.Quota;

/// <summary>
/// Đếm bằng <c>INCRBY</c> trên key <c>profitbrain:quota:{tenant}:{yyyyMMdd}</c>, hết hạn sau 48 giờ.
/// Redis lỗi thì cho qua (fail-open): mất Redis không được làm hỏng chat.
/// </summary>
internal sealed class RedisTokenQuota(IConnectionMultiplexer redis, ILogger<RedisTokenQuota> logger) : ITokenQuota
{
    private static readonly TimeSpan Ttl = TimeSpan.FromHours(48);

    public async Task<long> GetUsedAsync(Guid tenantId, DateOnly day, CancellationToken ct)
    {
        try
        {
            var value = await redis.GetDatabase().StringGetAsync(Key(tenantId, day));
            return value.TryParse(out long used) ? used : 0;
        }
        catch (Exception e) when (e is RedisException or TimeoutException)
        {
            logger.LogWarning(e, "Không đọc được quota AI từ Redis, cho qua");
            return 0;
        }
    }

    public async Task AddAsync(Guid tenantId, DateOnly day, long tokens, CancellationToken ct)
    {
        try
        {
            var db = redis.GetDatabase();
            var key = Key(tenantId, day);
            await db.StringIncrementAsync(key, tokens);
            await db.KeyExpireAsync(key, Ttl);
        }
        catch (Exception e) when (e is RedisException or TimeoutException)
        {
            logger.LogWarning(e, "Không ghi được quota AI vào Redis ({Tokens} token)", tokens);
        }
    }

    private static RedisKey Key(Guid tenantId, DateOnly day) => $"profitbrain:quota:{tenantId:N}:{day:yyyyMMdd}";
}
