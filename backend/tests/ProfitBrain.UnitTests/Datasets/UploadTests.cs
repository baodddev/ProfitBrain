using System.Text;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using NSubstitute.ExceptionExtensions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.UnitTests.Support;

namespace ProfitBrain.UnitTests.Datasets;

public class UploadTests : IAsyncLifetime
{
    private readonly TestApp _app = new();
    private Guid _datasetId;

    public async Task InitializeAsync()
    {
        await _app.SeedTenantsAsync();
        _app.ActAs(await _app.AddUserAsync(TestApp.TenantA, "analyst@a.test", SystemRoles.AnalystId), SystemRoles.Analyst);
        _datasetId = (await _app.SendAsync(new CreateDatasetCommand("Doanh số", null))).Id;
    }

    public async Task DisposeAsync() => await _app.DisposeAsync();

    private static UploadDatasetFileCommand Csv(Guid datasetId, string fileName = "../../etc/sales.csv")
    {
        var bytes = Encoding.UTF8.GetBytes("Ngày,Doanh thu\n05/03/2026,10\n");
        return new UploadDatasetFileCommand(datasetId, fileName, bytes.Length, new MemoryStream(bytes));
    }

    [Fact]
    public async Task Upload_stores_blob_creates_pending_version_and_publishes()
    {
        var accepted = await _app.SendAsync(Csv(_datasetId));

        var key = DatasetBlobKeys.Version(TestApp.TenantA, _datasetId, accepted.VersionId, DatasetFileFormat.Csv);
        await _app.Blob.Received(1).UploadAsync(key, Arg.Is<Stream>(s => s.Position == 0), "text/csv",
            Arg.Any<CancellationToken>());
        await _app.Events.Received(1).PublishAsync(new DatasetUploaded(TestApp.TenantA, _datasetId, accepted.VersionId),
            Arg.Any<CancellationToken>());
        var version = await _app.WithDbAsync(db => db.DatasetVersions.SingleAsync());
        version.Status.Should().Be(DatasetVersionStatus.Pending);
        version.FilePath.Should().Be(key);
        version.OriginalFileName.Should().Be("sales.csv", "chỉ giữ tên file, bỏ đường dẫn");
    }

    [Fact]
    public async Task Rejects_empty_oversized_and_disguised_files()
    {
        var empty = () => _app.SendAsync(new UploadDatasetFileCommand(_datasetId, "a.csv", 0, new MemoryStream()));
        await empty.Should().ThrowAsync<ValidationException>();

        var huge = () => _app.SendAsync(new UploadDatasetFileCommand(_datasetId, "a.csv", DatasetLimits.MaxFileBytes + 1,
            new MemoryStream("a"u8.ToArray())));
        await huge.Should().ThrowAsync<PayloadTooLargeException>();

        var disguised = () => _app.SendAsync(new UploadDatasetFileCommand(_datasetId, "a.xlsx", 3,
            new MemoryStream("a,b"u8.ToArray())));
        (await disguised.Should().ThrowAsync<ValidationException>()).Which.Errors.Should().Contain(e => e.PropertyName == "file");

        await _app.Blob.DidNotReceiveWithAnyArgs().UploadAsync(default!, default!, default!, default);
    }

    [Fact]
    public async Task Upload_while_worker_is_busy_is_conflict()
    {
        await _app.SendAsync(Csv(_datasetId)); // version Pending

        var act = () => _app.SendAsync(Csv(_datasetId));

        await act.Should().ThrowAsync<ConflictException>();
    }

    [Fact]
    public async Task New_upload_supersedes_version_awaiting_mapping()
    {
        var first = await _app.SendAsync(Csv(_datasetId));
        await _app.WithDbAsync(async db =>
        {
            var v = await db.DatasetVersions.SingleAsync();
            v.StartAnalysis(DateTimeOffset.UtcNow);
            v.CompleteAnalysis(new DetectedColumns(["Ngày"], new DatasetSchema("vi-VN", null,
                new Dictionary<string, string>(), []), []), null);
            return await db.SaveChangesAsync();
        });

        await _app.SendAsync(Csv(_datasetId));

        var superseded = await _app.WithDbAsync(db => db.DatasetVersions.SingleAsync(v => v.Id == first.VersionId));
        superseded.Status.Should().Be(DatasetVersionStatus.Failed);
        superseded.ErrorReport!.Message.Should().Contain("thay thế");
    }

    [Fact]
    public async Task Blob_is_removed_when_saving_version_fails()
    {
        _app.Events.PublishAsync(Arg.Any<DatasetUploaded>(), Arg.Any<CancellationToken>())
            .ThrowsAsync(new InvalidOperationException("outbox lỗi"));

        var act = () => _app.SendAsync(Csv(_datasetId));

        await act.Should().ThrowAsync<InvalidOperationException>();
        await _app.Blob.Received(1).DeleteAsync(Arg.Any<string>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Upload_to_missing_dataset_is_not_found()
    {
        var act = () => _app.SendAsync(Csv(Guid.NewGuid()));

        await act.Should().ThrowAsync<NotFoundException>();
    }

    [Fact]
    public async Task Version_of_another_dataset_is_not_found()
    {
        var accepted = await _app.SendAsync(Csv(_datasetId));
        var other = (await _app.SendAsync(new CreateDatasetCommand("Khác", null))).Id;

        var act = () => _app.SendAsync(new GetDatasetVersionQuery(other, accepted.VersionId));

        await act.Should().ThrowAsync<NotFoundException>();
        (await _app.SendAsync(new GetDatasetVersionQuery(_datasetId, accepted.VersionId))).Status
            .Should().Be(DatasetVersionStatus.Pending);
        (await _app.SendAsync(new ListDatasetVersionsQuery(_datasetId))).Items.Should().ContainSingle();
    }
}
