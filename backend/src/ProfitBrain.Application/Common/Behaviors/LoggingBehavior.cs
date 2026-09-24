using System.Diagnostics;
using MediatR;
using Microsoft.Extensions.Logging;

namespace ProfitBrain.Application.Common.Behaviors;

public sealed class LoggingBehavior<TRequest, TResponse>(ILogger<LoggingBehavior<TRequest, TResponse>> logger)
    : IPipelineBehavior<TRequest, TResponse>
    where TRequest : notnull
{
    private static readonly TimeSpan SlowThreshold = TimeSpan.FromMilliseconds(500);

    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next,
        CancellationToken cancellationToken)
    {
        var name = typeof(TRequest).Name;
        var start = Stopwatch.GetTimestamp();

        var response = await next();

        var elapsed = Stopwatch.GetElapsedTime(start);
        if (elapsed > SlowThreshold)
            logger.LogWarning("Use case {RequestName} chậm: {ElapsedMs:F0} ms", name, elapsed.TotalMilliseconds);
        else
            logger.LogDebug("Use case {RequestName} xong trong {ElapsedMs:F0} ms", name, elapsed.TotalMilliseconds);

        return response;
    }
}
