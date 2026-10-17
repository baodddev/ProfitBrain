using System.Runtime.CompilerServices;
using System.Text;

namespace ProfitBrain.Infrastructure.Agent;

/// <summary>Đọc luồng text/event-stream (chỉ các trường event và data) thành từng event.</summary>
internal static class SseReader
{
    public static async IAsyncEnumerable<(string Event, string Data)> ReadAsync(Stream stream,
        [EnumeratorCancellation] CancellationToken ct)
    {
        using var reader = new StreamReader(stream, Encoding.UTF8);
        string? name = null;
        var data = new StringBuilder();
        var hasData = false;

        while (await reader.ReadLineAsync(ct) is { } line)
        {
            if (line.Length == 0)
            {
                if (hasData)
                    yield return (name ?? "message", data.ToString());
                name = null;
                data.Clear();
                hasData = false;
                continue;
            }

            if (line[0] == ':')
                continue;

            var colon = line.IndexOf(':');
            var field = colon < 0 ? line : line[..colon];
            var value = colon < 0 ? "" : line[(colon + 1)..];
            if (value.StartsWith(' '))
                value = value[1..];

            if (field == "event")
            {
                name = value;
            }
            else if (field == "data")
            {
                if (hasData)
                    data.Append('\n');
                data.Append(value);
                hasData = true;
            }
        }
    }
}
