using ProfitBrain.Domain.Reports;

namespace ProfitBrain.UnitTests.Reports;

public class ReportTests
{
    private static readonly DateTimeOffset Now = DateTimeOffset.UtcNow;

    private static Report Pending() => Report.Request(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
        new DateOnly(2025, 1, 1), new DateOnly(2025, 12, 31), "Miền Trung", Now);

    [Fact]
    public void Complete_only_from_pending()
    {
        var report = Pending();
        report.Status.Should().Be(ReportStatus.Pending);
        report.Type.Should().Be(Report.AiSummary);

        report.Complete("{}", "a.pdf", "a.xlsx", Now);
        report.Status.Should().Be(ReportStatus.Completed);
        report.PdfKey.Should().Be("a.pdf");
        report.CompletedAt.Should().Be(Now);

        FluentActions.Invoking(() => report.Complete("{}", "b.pdf", "b.xlsx", Now)).Should().Throw<InvalidOperationException>();
        FluentActions.Invoking(() => report.Fail("x", Now)).Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void Fail_only_from_pending()
    {
        var report = Pending();
        report.Fail("Lỗi", Now);
        report.Status.Should().Be(ReportStatus.Failed);
        report.Error.Should().Be("Lỗi");
        FluentActions.Invoking(() => report.Complete("{}", "a.pdf", "a.xlsx", Now)).Should().Throw<InvalidOperationException>();
    }
}
