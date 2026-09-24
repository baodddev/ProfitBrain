namespace ProfitBrain.Application.Abstractions;

/// <summary>
/// Publish integration event qua transactional outbox: message được ghi cùng <c>SaveChangesAsync</c> của
/// <see cref="IApplicationDbContext"/> và chỉ được gửi đi khi transaction đó commit.
/// </summary>
public interface IEventPublisher
{
    Task PublishAsync<T>(T message, CancellationToken cancellationToken = default) where T : class;
}
