using Microsoft.AspNetCore;
using OpenIddict.Validation;
using OpenIddict.Validation.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;
using static OpenIddict.Validation.OpenIddictValidationEvents;

namespace ProfitBrain.Api.Authorization;

/// <summary>
/// Khi không tải được discovery document/JWKS của Authorization Server, OpenIddict trả challenge với
/// <c>error=server_error</c> và status 500. Đây là lỗi tạm thời của dịch vụ phụ thuộc chứ không phải lỗi của API,
/// nên đổi thành 503 kèm <c>Retry-After</c> để client và load balancer biết có thể thử lại.
/// </summary>
internal sealed class AuthServerUnavailableHandler : IOpenIddictValidationHandler<ProcessChallengeContext>
{
    private const int RetryAfterSeconds = 30;

    public static OpenIddictValidationHandlerDescriptor Descriptor { get; } =
        OpenIddictValidationHandlerDescriptor.CreateBuilder<ProcessChallengeContext>()
            .UseSingletonHandler<AuthServerUnavailableHandler>()
            // Chạy ngay sau handler gán status code mặc định của OpenIddict.
            .SetOrder(OpenIddictValidationAspNetCoreHandlers.AttachHttpResponseCode<ProcessChallengeContext>.Descriptor.Order + 1)
            .SetType(OpenIddictValidationHandlerType.Custom)
            .Build();

    public ValueTask HandleAsync(ProcessChallengeContext context)
    {
        if (context.Response?.Error is not Errors.ServerError)
            return ValueTask.CompletedTask;

        var response = context.Transaction.GetHttpRequest()?.HttpContext.Response;
        if (response is not null)
        {
            response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            response.Headers.RetryAfter = RetryAfterSeconds.ToString();
        }

        return ValueTask.CompletedTask;
    }
}
