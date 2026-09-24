using System.Diagnostics;
using System.Security.Claims;
using ProfitBrain.Api.Authorization;
using Serilog.Context;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace ProfitBrain.Api.Middleware;

/// <summary>
/// Gắn CorrelationId / TenantId / UserId vào mọi log của request (mục 12).
/// Đặt sau UseAuthentication để đọc được claim.
/// </summary>
internal sealed class RequestContextLoggingMiddleware(RequestDelegate next)
{
    public const string HeaderName = "X-Correlation-Id";

    public async Task InvokeAsync(HttpContext context)
    {
        var correlationId = context.Request.Headers[HeaderName].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(correlationId) || correlationId.Length > 64)
            correlationId = Activity.Current?.TraceId.ToString() ?? context.TraceIdentifier;

        context.Response.OnStarting(() =>
        {
            context.Response.Headers[HeaderName] = correlationId;
            return Task.CompletedTask;
        });

        using (LogContext.PushProperty("CorrelationId", correlationId))
        using (LogContext.PushProperty("TenantId", context.User.FindFirstValue(ProfitBrainClaims.TenantId)))
        using (LogContext.PushProperty("UserId", context.User.FindFirstValue(Claims.Subject)))
        {
            await next(context);
        }
    }
}
