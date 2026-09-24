using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.UnitTests.Datasets;

public class DatasetVersionTests
{
    private static readonly DateTimeOffset Now = new(2026, 9, 25, 8, 0, 0, TimeSpan.Zero);
    private static readonly DatasetSchema Mapping = new("vi-VN", null,
        new Dictionary<string, string> { ["txn_date"] = "Ngày", ["revenue"] = "Doanh thu" }, []);
    private static readonly DetectedColumns Detected = new(["Ngày", "Doanh thu"], Mapping, []);

    private static DatasetVersion NewVersion() =>
        new(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "k", "sales.csv", 10, DatasetFileFormat.Csv, Guid.NewGuid(), Now);

    [Fact]
    public void Manual_mapping_path_reaches_ready()
    {
        var version = NewVersion();

        version.StartAnalysis(Now);
        version.CompleteAnalysis(Detected, autoMapping: null);
        version.Status.Should().Be(DatasetVersionStatus.AwaitingMapping);
        version.ConfirmMapping(Mapping);
        version.MarkReady(42, Now.AddMinutes(1));

        version.Status.Should().Be(DatasetVersionStatus.Ready);
        version.RowCount.Should().Be(42);
        version.Mapping.Should().Be(Mapping);
        version.CompletedAt.Should().Be(Now.AddMinutes(1));
        version.IsInProgress.Should().BeFalse();
    }

    [Fact]
    public void Saved_mapping_skips_awaiting_mapping()
    {
        var version = NewVersion();
        version.StartAnalysis(Now);

        version.CompleteAnalysis(Detected, autoMapping: Mapping);

        version.Status.Should().Be(DatasetVersionStatus.Importing);
        version.DetectedColumns.Should().Be(Detected);
    }

    [Fact]
    public void Cannot_mark_ready_before_import()
    {
        var act = () => NewVersion().MarkReady(1, Now);

        act.Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void Failed_version_cannot_fail_again()
    {
        var version = NewVersion();
        version.MarkFailed(ImportErrorReport.FileError("hỏng"), Now);

        var act = () => version.MarkFailed(ImportErrorReport.FileError("lần 2"), Now);

        act.Should().Throw<InvalidOperationException>();
        version.ErrorReport!.Message.Should().Be("hỏng");
    }

    [Theory]
    [InlineData(DatasetVersionStatus.Pending, true, true)]
    [InlineData(DatasetVersionStatus.AwaitingMapping, true, false)]
    [InlineData(DatasetVersionStatus.Importing, true, true)]
    public void In_progress_and_busy_flags(DatasetVersionStatus status, bool inProgress, bool busy)
    {
        var version = NewVersion();
        if (status != DatasetVersionStatus.Pending)
        {
            version.StartAnalysis(Now);
            version.CompleteAnalysis(Detected, null);
        }
        if (status == DatasetVersionStatus.Importing)
            version.ConfirmMapping(Mapping);

        version.Status.Should().Be(status);
        version.IsInProgress.Should().Be(inProgress);
        version.IsBusy.Should().Be(busy);
    }
}
