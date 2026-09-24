using FluentValidation;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.UnitTests.Support;

namespace ProfitBrain.UnitTests.Datasets;

public class ConfirmMappingTests : IAsyncLifetime
{
    private readonly TestApp _app = new();
    private Guid _datasetId;
    private Guid _versionId;

    private static readonly DatasetSchema Valid = new("vi-VN", "d/M/yyyy",
        new Dictionary<string, string> { ["txn_date"] = "Ngày", ["revenue"] = "Doanh thu" }, ["Ghi chú"]);

    public async Task InitializeAsync()
    {
        await _app.SeedTenantsAsync();
        var user = await _app.AddUserAsync(TestApp.TenantA, "analyst@a.test", SystemRoles.AnalystId);
        _app.ActAs(user, SystemRoles.Analyst);
        _datasetId = (await _app.SendAsync(new CreateDatasetCommand("Doanh số", null))).Id;
        _versionId = Guid.NewGuid();
        await _app.WithDbAsync(async db =>
        {
            var v = new DatasetVersion(_versionId, TestApp.TenantA, _datasetId, "k", "a.csv", 1, DatasetFileFormat.Csv,
                user.Id, DateTimeOffset.UtcNow);
            v.StartAnalysis(DateTimeOffset.UtcNow);
            v.CompleteAnalysis(new DetectedColumns(["Ngày", "Doanh thu", "Ghi chú"], Valid, []), null);
            db.DatasetVersions.Add(v);
            return await db.SaveChangesAsync();
        });
    }

    public async Task DisposeAsync() => await _app.DisposeAsync();

    [Fact]
    public async Task Confirm_saves_mapping_moves_to_importing_and_publishes()
    {
        await _app.SendAsync(new ConfirmMappingCommand(_datasetId, _versionId, Valid));

        var version = await _app.WithDbAsync(db => db.DatasetVersions.SingleAsync());
        version.Status.Should().Be(DatasetVersionStatus.Importing);
        version.Mapping!.ExtraColumns.Should().Equal("Ghi chú");
        (await _app.SendAsync(new GetDatasetQuery(_datasetId))).Schema!.DateFormat.Should().Be("d/M/yyyy");
        await _app.Events.Received(1).PublishAsync(new DatasetImportRequested(TestApp.TenantA, _datasetId, _versionId),
            Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Mapping_to_column_not_in_file_is_rejected()
    {
        var wrong = Valid with { Columns = new Dictionary<string, string> { ["txn_date"] = "Ngày", ["revenue"] = "Tổng" } };

        var act = () => _app.SendAsync(new ConfirmMappingCommand(_datasetId, _versionId, wrong));

        (await act.Should().ThrowAsync<ValidationException>()).Which.Errors
            .Should().Contain(e => e.PropertyName == "columns.revenue");
    }

    [Fact]
    public async Task Confirm_twice_is_conflict()
    {
        await _app.SendAsync(new ConfirmMappingCommand(_datasetId, _versionId, Valid));

        var act = () => _app.SendAsync(new ConfirmMappingCommand(_datasetId, _versionId, Valid));

        await act.Should().ThrowAsync<ConflictException>();
    }

    [Fact]
    public async Task Preview_without_current_version_is_empty()
    {
        var preview = await _app.SendAsync(new GetDatasetPreviewQuery(_datasetId));

        preview.VersionId.Should().BeNull();
        preview.Rows.Should().BeEmpty();
    }

    [Fact]
    public async Task Preview_limit_is_validated()
    {
        var act = () => _app.SendAsync(new GetDatasetPreviewQuery(_datasetId, 101));

        (await act.Should().ThrowAsync<ValidationException>()).Which.Errors.Should().Contain(e => e.PropertyName == "limit");
    }
}
