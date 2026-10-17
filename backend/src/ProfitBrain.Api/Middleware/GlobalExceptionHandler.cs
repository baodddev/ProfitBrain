using System.Text.Json;
using FluentValidation;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using ProfitBrain.Application.Common.Exceptions;

namespace ProfitBrain.Api.Middleware;

/// <summary>Chuyển exception thành ProblemDetails (RFC 9457) theo quy ước mục 7.1.</summary>
internal sealed class GlobalExceptionHandler(IProblemDetailsService problemDetails, ILogger<GlobalExceptionHandler> logger)
    : IExceptionHandler
{
    private const string TypeBase = "https://profitbrain/errors/";
    private const string ConcurrentWriteMessage = "Dữ liệu vừa được thay đổi bởi một thao tác khác, vui lòng tải lại và thử lại.";

    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception,
        CancellationToken cancellationToken)
    {
        var (status, type, title) = exception switch
        {
            ValidationException => (StatusCodes.Status400BadRequest, "validation", "Dữ liệu không hợp lệ"),
            BadHttpRequestException bad => (bad.StatusCode, "bad-request", "Yêu cầu không hợp lệ"),
            NotFoundException => (StatusCodes.Status404NotFound, "not-found", exception.Message),
            ForbiddenAccessException => (StatusCodes.Status403Forbidden, "forbidden", exception.Message),
            ConflictException => (StatusCodes.Status409Conflict, "conflict", exception.Message),
            PayloadTooLargeException => (StatusCodes.Status413PayloadTooLarge, "payload-too-large", exception.Message),
            ServiceUnavailableException => (StatusCodes.Status503ServiceUnavailable, "service-unavailable", exception.Message),
            TooManyRequestsException => (StatusCodes.Status429TooManyRequests, "too-many-requests", exception.Message),
            // Hai request ghi cùng lúc: vi phạm unique (vd. upload đồng thời) hoặc xmin đã đổi (vd. xác nhận mapping trùng).
            DbUpdateConcurrencyException or DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } } =>
                (StatusCodes.Status409Conflict, "conflict", ConcurrentWriteMessage),
            _ => (StatusCodes.Status500InternalServerError, "internal", "Lỗi hệ thống")
        };

        if (status >= 500)
            logger.LogError(exception, "Lỗi không xử lý được");

        var details = new ProblemDetails { Status = status, Type = TypeBase + type, Title = title };
        if (exception is ValidationException validation)
        {
            details.Extensions["errors"] = validation.Errors
                .GroupBy(e => JsonNamingPolicy.CamelCase.ConvertName(e.PropertyName))
                .ToDictionary(g => g.Key, g => g.Select(e => e.ErrorMessage).Distinct().ToArray());
        }

        if (exception is TooManyRequestsException tooMany)
            httpContext.Response.Headers.RetryAfter = tooMany.RetryAfterSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture);

        httpContext.Response.StatusCode = status;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            ProblemDetails = details,
            Exception = exception
        });
    }
}
