using System.Security.Cryptography;
using System.Text;

namespace ProfitBrain.Application.Common.Security;

/// <summary>Token ngẫu nhiên dùng một lần (lời mời...). DB chỉ lưu SHA-256 của token.</summary>
public static class OpaqueToken
{
    public static string Generate() => Base64Url(RandomNumberGenerator.GetBytes(32));

    public static string Hash(string token) => Base64Url(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
