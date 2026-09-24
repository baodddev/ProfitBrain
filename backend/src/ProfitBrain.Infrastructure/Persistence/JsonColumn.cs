using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace ProfitBrain.Infrastructure.Persistence;

/// <summary>Lưu record/value object thành cột jsonb (System.Text.Json, camelCase; key của dictionary giữ nguyên).</summary>
internal static class JsonColumn
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public static PropertyBuilder<T?> IsJson<T>(this PropertyBuilder<T?> property) where T : class =>
        property.HasConversion((ValueConverter)new JsonValueConverter<T>(), new JsonValueComparer<T>()).HasColumnType("jsonb");

    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);

    public static T Deserialize<T>(string json) => JsonSerializer.Deserialize<T>(json, Options)!;

    private sealed class JsonValueConverter<T>() : ValueConverter<T, string>(
        v => Serialize(v), s => Deserialize<T>(s)) where T : class;

    private sealed class JsonValueComparer<T>() : ValueComparer<T>(
        (a, b) => Serialize(a) == Serialize(b),
        v => Serialize(v).GetHashCode(),
        v => Deserialize<T>(Serialize(v))) where T : class;
}
