using FluentValidation;
using NSubstitute;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Domain.Users;
using ProfitBrain.UnitTests.Support;

namespace ProfitBrain.UnitTests.Datasets;

public class DatasetFeatureTests : IAsyncLifetime
{
    private readonly TestApp _app = new();
    private User _analystA = null!;
    private User _analystB = null!;

    public async Task InitializeAsync()
    {
        await _app.SeedTenantsAsync();
        _analystA = await _app.AddUserAsync(TestApp.TenantA, "analyst@a.test", SystemRoles.AnalystId);
        _analystB = await _app.AddUserAsync(TestApp.TenantB, "analyst@b.test", SystemRoles.AnalystId);
        _app.ActAs(_analystA, SystemRoles.Analyst);
    }

    public async Task DisposeAsync() => await _app.DisposeAsync();

    [Fact]
    public async Task Datasets_are_isolated_per_tenant()
    {
        await _app.SendAsync(new CreateDatasetCommand("Doanh số 2026", "file tháng"));
        _app.ActAs(_analystB, SystemRoles.Analyst);
        var created = await _app.SendAsync(new CreateDatasetCommand("Doanh số 2026", null));

        var page = await _app.SendAsync(new ListDatasetsQuery());

        page.Items.Should().ContainSingle().Which.Id.Should().Be(created.Id);
        page.Items[0].RowCount.Should().BeNull("chưa import version nào");
    }

    [Fact]
    public async Task Duplicate_name_in_same_tenant_is_conflict_ignoring_case()
    {
        await _app.SendAsync(new CreateDatasetCommand("Doanh số", null));

        var act = () => _app.SendAsync(new CreateDatasetCommand("  doanh SỐ ", null));

        await act.Should().ThrowAsync<ConflictException>();
    }

    [Fact]
    public async Task Get_dataset_of_another_tenant_is_not_found()
    {
        var created = await _app.SendAsync(new CreateDatasetCommand("A", null));
        _app.ActAs(_analystB, SystemRoles.Analyst);

        var act = () => _app.SendAsync(new GetDatasetQuery(created.Id));

        await act.Should().ThrowAsync<NotFoundException>();
    }

    [Fact]
    public async Task Delete_hides_dataset_publishes_event_and_frees_the_name()
    {
        var created = await _app.SendAsync(new CreateDatasetCommand("Tạm", null));

        await _app.SendAsync(new DeleteDatasetCommand(created.Id));

        await _app.Events.Received(1).PublishAsync(new DatasetDeleted(TestApp.TenantA, created.Id), Arg.Any<CancellationToken>());
        (await _app.SendAsync(new ListDatasetsQuery())).Items.Should().BeEmpty();
        await _app.SendAsync(new CreateDatasetCommand("Tạm", null)); // tên được dùng lại
    }

    [Fact]
    public async Task Delete_is_blocked_while_a_file_is_being_processed()
    {
        var created = await _app.SendAsync(new CreateDatasetCommand("Đang xử lý", null));
        await _app.WithDbAsync(async db =>
        {
            db.DatasetVersions.Add(new DatasetVersion(Guid.NewGuid(), TestApp.TenantA, created.Id, "k", "a.csv", 1,
                DatasetFileFormat.Csv, _analystA.Id, DateTimeOffset.UtcNow));
            return await db.SaveChangesAsync();
        });

        var act = () => _app.SendAsync(new DeleteDatasetCommand(created.Id));

        await act.Should().ThrowAsync<ConflictException>();
    }

    [Fact]
    public async Task Update_schema_validates_and_saves()
    {
        var created = await _app.SendAsync(new CreateDatasetCommand("Schema", null));
        var invalid = new DatasetSchema("vi-VN", null, new Dictionary<string, string> { ["txn_date"] = "Ngày" }, []);

        var act = () => _app.SendAsync(new UpdateDatasetSchemaCommand(created.Id, invalid));
        (await act.Should().ThrowAsync<ValidationException>())
            .Which.Errors.Should().Contain(e => e.PropertyName == "columns.revenue");

        var valid = invalid with { Columns = new Dictionary<string, string> { ["txn_date"] = "Ngày", ["revenue"] = " DT " } };
        await _app.SendAsync(new UpdateDatasetSchemaCommand(created.Id, valid));

        (await _app.SendAsync(new GetDatasetQuery(created.Id))).Schema!.Columns["revenue"].Should().Be("DT");
    }

    [Fact]
    public async Task Fields_catalog_lists_required_fields_first()
    {
        var fields = await _app.SendAsync(new ListDatasetFieldsQuery());

        fields.Take(2).Select(f => f.Key).Should().Equal("txn_date", "revenue");
        fields.Should().OnlyHaveUniqueItems(f => f.Key);
    }
}
