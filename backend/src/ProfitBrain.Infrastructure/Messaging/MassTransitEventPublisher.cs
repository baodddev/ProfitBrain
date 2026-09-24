using MassTransit;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Messaging;

/// <summary>Với bus outbox, <see cref="IPublishEndpoint"/> ghi message vào AppDbContext thay vì gửi thẳng.</summary>
internal sealed class MassTransitEventPublisher(IPublishEndpoint publishEndpoint) : IEventPublisher
{
    public Task PublishAsync<T>(T message, CancellationToken cancellationToken = default) where T : class =>
        publishEndpoint.Publish(message, cancellationToken);
}
