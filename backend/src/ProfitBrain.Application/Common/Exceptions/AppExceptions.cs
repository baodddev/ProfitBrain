namespace ProfitBrain.Application.Common.Exceptions;

public sealed class NotFoundException(string resource, object key)
    : Exception($"Không tìm thấy {resource} ({key}).");

public sealed class ForbiddenAccessException(string message) : Exception(message);

public sealed class ConflictException(string message) : Exception(message);

public sealed class PayloadTooLargeException(string message) : Exception(message);

public sealed class ServiceUnavailableException(string message) : Exception(message);
