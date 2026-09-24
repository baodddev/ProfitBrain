using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Users;

/// <summary>Lời mời tham gia tenant. Chỉ lưu hash của token, token gốc chỉ nằm trong link gửi qua email.</summary>
public class Invitation : ITenantOwned
{
    private Invitation() { }

    public Invitation(Guid tenantId, string email, Guid roleId, string tokenHash, Guid invitedBy,
        DateTimeOffset createdAt, TimeSpan lifetime)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(email);
        ArgumentException.ThrowIfNullOrWhiteSpace(tokenHash);
        Id = Guid.NewGuid();
        TenantId = tenantId;
        Email = email.Trim();
        NormalizedEmail = Email.ToUpperInvariant();
        RoleId = roleId;
        TokenHash = tokenHash;
        InvitedBy = invitedBy;
        CreatedAt = createdAt;
        ExpiresAt = createdAt.Add(lifetime);
    }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public string Email { get; private set; } = null!;
    public string NormalizedEmail { get; private set; } = null!;
    public Guid RoleId { get; private set; }
    public string TokenHash { get; private set; } = null!;
    public Guid InvitedBy { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset ExpiresAt { get; private set; }
    public DateTimeOffset? AcceptedAt { get; private set; }

    public bool IsUsable(DateTimeOffset now) => AcceptedAt is null && now < ExpiresAt;

    public void Accept(DateTimeOffset now)
    {
        if (!IsUsable(now))
            throw new InvalidOperationException("Lời mời đã được sử dụng hoặc đã hết hạn.");
        AcceptedAt = now;
    }
}
