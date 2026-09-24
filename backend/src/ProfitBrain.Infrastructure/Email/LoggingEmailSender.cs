using Microsoft.Extensions.Logging;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Email;

/// <summary>Chỉ dùng cho Development: ghi email ra log thay vì gửi thật (SMTP sẽ bổ sung sau).</summary>
internal sealed class LoggingEmailSender(ILogger<LoggingEmailSender> logger) : IEmailSender
{
    public Task SendAsync(string to, string subject, string htmlBody, CancellationToken cancellationToken = default)
    {
        logger.LogInformation("[DEV EMAIL] To: {To} | Subject: {Subject}\n{Body}", to, subject, htmlBody);
        return Task.CompletedTask;
    }
}
