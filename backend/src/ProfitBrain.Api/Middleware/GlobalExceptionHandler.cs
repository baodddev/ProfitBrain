using System.Text.Json;
using FluentValidation;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using ProfitBrain.Application.Common.Exceptions;

namespace ProfitBrain.Api.Middleware;

/// <summary>Chuyển exception thành ProblemDetails (RFC 9457) theo quy ước mục 7.1.</summary>
internal sealed class GlobalExceptionHandler(IProblemDetailsService problemDetails, ILogger<GlobalExceptionHandler> logger)
    : IExceptionHandler
{
    private const string TypeBase = "https://profitbrain/errors/";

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

        httpContext.Response.StatusCode = status;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            ProblemDetails = details,
            Exception = exception
        });
    }
}
