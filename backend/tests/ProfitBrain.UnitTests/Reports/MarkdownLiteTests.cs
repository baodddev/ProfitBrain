using ProfitBrain.Infrastructure.Reports;

namespace ProfitBrain.UnitTests.Reports;

public class MarkdownLiteTests
{
    [Fact]
    public void Parses_headings_bullets_and_paragraphs() =>
        MarkdownLite.Parse("## Nhận xét\n- Doanh thu **tăng** 5%.\n* Chi phí `ổn định`\n1. Đầu tiên\n\nĐoạn văn\nnối dòng.")
            .Should().Equal(
                new MdHeading("Nhận xét"),
                new MdBullet("Doanh thu tăng 5%."),
                new MdBullet("Chi phí ổn định"),
                new MdBullet("Đầu tiên"),
                new MdParagraph("Đoạn văn nối dòng."));

    [Fact]
    public void Handles_crlf_and_blank_input()
    {
        MarkdownLite.Parse("").Should().BeEmpty();
        MarkdownLite.Parse("# A\r\n- b\r\n").Should().Equal(new MdHeading("A"), new MdBullet("b"));
    }
}
