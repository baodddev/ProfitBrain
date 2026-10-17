using System.Text.RegularExpressions;

namespace ProfitBrain.Infrastructure.Reports;

internal abstract record MdBlock(string Text);

internal sealed record MdHeading(string Text) : MdBlock(Text);

internal sealed record MdBullet(string Text) : MdBlock(Text);

internal sealed record MdParagraph(string Text) : MdBlock(Text);

/// <summary>
/// Đủ cho phần nhận xét/đề xuất agent viết (tiêu đề, gạch đầu dòng, đoạn văn) để in vào PDF/Excel.
/// shortcut: bỏ in đậm/nghiêng/code thay vì render; cần bảng hay link thì dùng thư viện Markdown thật.
/// </summary>
internal static partial class MarkdownLite
{
    public static IReadOnlyList<MdBlock> Parse(string markdown)
    {
        var blocks = new List<MdBlock>();
        var paragraph = new List<string>();

        void Flush()
        {
            if (paragraph.Count > 0)
                blocks.Add(new MdParagraph(string.Join(' ', paragraph)));
            paragraph.Clear();
        }

        foreach (var raw in markdown.ReplaceLineEndings("\n").Split('\n'))
        {
            var line = raw.Trim();
            if (line.Length == 0)
            {
                Flush();
                continue;
            }
            if (Heading().Match(line) is { Success: true } h)
            {
                Flush();
                blocks.Add(new MdHeading(Inline(h.Groups[1].Value)));
            }
            else if (Bullet().Match(line) is { Success: true } b)
            {
                Flush();
                blocks.Add(new MdBullet(Inline(b.Groups[1].Value)));
            }
            else
            {
                paragraph.Add(Inline(line));
            }
        }
        Flush();
        return blocks;
    }

    private static string Inline(string text) => Emphasis().Replace(text, "").Trim();

    [GeneratedRegex(@"^#{1,6}\s+(.*)$")]
    private static partial Regex Heading();

    [GeneratedRegex(@"^(?:[-*+]|\d+[.)])\s+(.*)$")]
    private static partial Regex Bullet();

    [GeneratedRegex(@"\*\*|__|`")]
    private static partial Regex Emphasis();
}
