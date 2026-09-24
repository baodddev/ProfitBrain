namespace ProfitBrain.Infrastructure.Messaging;

public sealed class RabbitMqOptions
{
    public const string SectionName = "RabbitMq";

    public string Host { get; set; } = "localhost";
    public ushort Port { get; set; } = 5672;
    public string VirtualHost { get; set; } = "/";
    public string Username { get; set; } = "guest";
    public string Password { get; set; } = "guest";
}

public sealed class MessagingOptions
{
    public const string SectionName = "Messaging";

    /// <summary>Khoảng chờ giữa các lần retry lỗi hạ tầng (ms). Null → 1s, 5s, 15s. Test đặt ngắn hơn.</summary>
    public int[]? RetryIntervalsMs { get; set; }
}
