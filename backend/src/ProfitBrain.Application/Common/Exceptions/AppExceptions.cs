namespace ProfitBrain.Application.Common.Exceptions;

public sealed class NotFoundException(string resource, object key)
    : Exception($"Không tìm thấy {resource} ({key}).");

public sealed class ForbiddenAccessException(string message) : Exception(message);

public sealed class ConflictException(string message) : Exception(message);

public sealed class PayloadTooLargeException(string message) : Exception(message);

public sealed class ServiceUnavailableException(string message) : Exception(message);

/// <summary>429: vượt hạn mức hoặc gửi quá nhanh; <see cref="RetryAfterSeconds"/> thành header Retry-After.</summary>
public sealed class TooManyRequestsException(string message, int retryAfterSeconds) : Exception(message)
{
    public int RetryAfterSeconds { get; } = retryAfterSeconds;
}
