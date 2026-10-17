using System.Text;
using ProfitBrain.Infrastructure.Agent;

namespace ProfitBrain.UnitTests.Agent;

public class SseReaderTests
{
    [Fact]
    public async Task Parses_events_split_across_chunks()
    {
        var events = await ReadAsync(
            Encoding.UTF8.GetBytes("event: token\ndata: {\"text\":\"Xin \"}\n\nevent: done\nda"),
            Encoding.UTF8.GetBytes("ta: {\"answer\":\"chào\"}\n\n"));

        events.Should().Equal(("token", "{\"text\":\"Xin \"}"), ("done", "{\"answer\":\"chào\"}"));
    }

    [Fact]
    public async Task Utf8_split_inside_character()
    {
        var bytes = Encoding.UTF8.GetBytes("event: token\ndata: {\"text\":\"Miền\"}\n\n");
        var split = Array.IndexOf(bytes, Encoding.UTF8.GetBytes("ề")[0]) + 1; // giữa 2 byte của "ề"

        var events = await ReadAsync(bytes[..split], bytes[split..]);

        events.Should().Equal(("token", "{\"text\":\"Miền\"}"));
    }

    [Fact]
    public async Task Multiple_data_lines_and_comments()
    {
        (await ReadAsync(Encoding.UTF8.GetBytes(": ping\nevent: x\ndata: a\ndata: b\n\n")))
            .Should().Equal(("x", "a\nb"));
        (await ReadAsync(Encoding.UTF8.GetBytes("data: z\n\n"))).Should().Equal(("message", "z"));
    }

    private static async Task<List<(string, string)>> ReadAsync(params byte[][] chunks)
    {
        var result = new List<(string, string)>();
        await foreach (var e in SseReader.ReadAsync(new ChunkedStream(chunks), CancellationToken.None))
            result.Add(e);
        return result;
    }

    /// <summary>Trả từng mảnh đúng như mạng có thể cắt.</summary>
    private sealed class ChunkedStream(byte[][] chunks) : Stream
    {
        private int _index;

        public override int Read(byte[] buffer, int offset, int count)
        {
            if (_index == chunks.Length)
                return 0;
            var chunk = chunks[_index++];
            chunk.CopyTo(buffer, offset);
            return chunk.Length;
        }

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
