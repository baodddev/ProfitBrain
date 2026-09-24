using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Identity;

/// <summary>
/// Authorization Server không có "người dùng hiện tại" theo nghĩa của API (chưa có access token).
/// Use case nào cần <see cref="ICurrentUser"/> thì không được gọi từ đây.
/// </summary>
internal sealed class UnavailableCurrentUser : ICurrentUser
{
    public bool IsAuthenticated => false;
    public Guid UserId => throw Unavailable();
    public Guid TenantId => throw Unavailable();
    public IReadOnlyList<string> Roles => throw Unavailable();

    private static InvalidOperationException Unavailable() =>
        new("ICurrentUser không khả dụng trên Authorization Server.");
}
