using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Amazon.S3;
using Amazon.S3.Model;
using MassTransit;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Npgsql;
using NpgsqlTypes;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;
using ProfitBrain.Infrastructure.Storage;

namespace ProfitBrain.IntegrationTests;

/// <summary>Luồng upload → Worker phân tích → mapping → import trên Postgres + RabbitMQ + S3 thật.</summary>
public class DatasetImportTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);
    private HttpClient Viewer => factory.ClientFor(ApiFactory.ViewerA, ApiFactory.TenantA, SystemRoles.Viewer);
    private HttpClient OtherTenant => factory.ClientFor(ApiFactory.AnalystB, ApiFactory.TenantB, SystemRoles.Analyst);

    [DockerFact]
    public async Task Upload_is_analyzed_and_waits_for_mapping_with_suggestions()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);

        var versionId = await DatasetApi.UploadOkAsync(Admin, datasetId, DatasetTestFiles.SalesCsv());
        var version = await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "AwaitingMapping", "Failed");

        version.GetProperty("status").GetString().Should().Be("AwaitingMapping", version.ToString());
        var detected = version.GetProperty("detectedColumns");
        detected.GetProperty("headers").GetArrayLength().Should().Be(8);
        detected.GetProperty("sampleRows").GetArrayLength().Should().Be(3);
        var suggested = detected.GetProperty("suggestedMapping");
        suggested.GetProperty("dateFormat").GetString().Should().Be("d/M/yyyy");
        var columns = suggested.GetProperty("columns");
        columns.GetProperty("txn_date").GetString().Should().Be("Ngày");
        columns.GetProperty("revenue").GetString().Should().Be("Doanh thu");

        var versions = await Viewer.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{datasetId}/versions");
        versions.GetProperty("items").GetArrayLength().Should().Be(1);
    }

    [DockerFact]
    public async Task Broken_file_fails_with_readable_message()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);

        var versionId = await DatasetApi.UploadOkAsync(Admin, datasetId, DatasetTestFiles.Csv("Ngày,Ngày", "1,2"));
        var version = await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "Failed", "AwaitingMapping");

        version.GetProperty("status").GetString().Should().Be("Failed");
        version.GetProperty("errorReport").GetProperty("message").GetString().Should().Contain("trùng");
    }

    [DockerFact]
    public async Task Upload_permissions_and_validation()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);

        (await DatasetApi.UploadAsync(Viewer, datasetId, DatasetTestFiles.SalesCsv(), "a.csv"))
            .StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await DatasetApi.UploadAsync(OtherTenant, datasetId, DatasetTestFiles.SalesCsv(), "a.csv"))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await DatasetApi.UploadAsync(Admin, datasetId, "a,b"u8.ToArray(), "a.xlsx"))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await DatasetApi.UploadAsync(Admin, datasetId, new byte[51 * 1024 * 1024], "big.csv"))
            .StatusCode.Should().Be(HttpStatusCode.RequestEntityTooLarge);
    }

    private static object Mapping() => new
    {
        culture = "vi-VN",
        dateFormat = (string?)null,
        columns = new Dictionary<string, string>
        {
            ["txn_date"] = "Ngày", ["product_code"] = "Mã SP", ["product_name"] = "Tên sản phẩm",
            ["region"] = "Khu vực", ["quantity"] = "Số lượng", ["revenue"] = "Doanh thu", ["cost"] = "Giá vốn"
        },
        extraColumns = new[] { "Ghi chú" }
    };

    private async Task<(Guid DatasetId, Guid VersionId)> ImportSalesAsync()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);
        var versionId = await DatasetApi.UploadOkAsync(Admin, datasetId, DatasetTestFiles.SalesCsv());
        await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "AwaitingMapping");
        (await Admin.PostAsJsonAsync($"/api/v1/datasets/{datasetId}/versions/{versionId}/mapping", Mapping()))
            .StatusCode.Should().Be(HttpStatusCode.Accepted);
        var ready = await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "Ready", "Failed");
        ready.GetProperty("status").GetString().Should().Be("Ready", ready.ToString());
        return (datasetId, versionId);
    }

    [DockerFact]
    public async Task Confirmed_mapping_imports_normalized_rows()
    {
        var (datasetId, versionId) = await ImportSalesAsync();

        var dataset = await Admin.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{datasetId}");
        dataset.GetProperty("currentVersionId").GetGuid().Should().Be(versionId);
        var version = await Admin.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{datasetId}/versions/{versionId}");
        version.GetProperty("rowCount").GetInt32().Should().Be(3);
        version.GetProperty("isCurrent").GetBoolean().Should().BeTrue();

        var preview = await Viewer.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{datasetId}/preview");
        var rows = preview.GetProperty("rows").EnumerateArray().ToList();
        rows.Should().HaveCount(3);
        rows[0].GetProperty("txnDate").GetString().Should().Be("2026-03-05");
        rows[0].GetProperty("revenue").GetDecimal().Should().Be(1234567.5m);
        rows[0].GetProperty("cost").GetDecimal().Should().Be(800000m);
        rows[0].GetProperty("region").GetString().Should().Be("Hà Nội");
        rows[0].GetProperty("extra").GetProperty("Ghi chú").GetString().Should().Be("Khách quen");
        rows[1].GetProperty("extra").GetProperty("Ghi chú").ValueKind.Should().Be(JsonValueKind.Null);

        var list = await Viewer.GetFromJsonAsync<JsonElement>("/api/v1/datasets?pageSize=100");
        var summary = list.GetProperty("items").EnumerateArray().Single(d => d.GetProperty("id").GetGuid() == datasetId);
        summary.GetProperty("rowCount").GetInt32().Should().Be(3);
        summary.GetProperty("minDate").GetString().Should().Be("2026-03-05");
        summary.GetProperty("maxDate").GetString().Should().Be("2026-03-07");
    }

    [DockerFact]
    public async Task Next_upload_with_same_headers_imports_automatically_and_keeps_three_versions()
    {
        var (datasetId, _) = await ImportSalesAsync();

        Guid latest = default;
        for (var i = 0; i < 3; i++)
        {
            latest = await DatasetApi.UploadOkAsync(Admin, datasetId, DatasetTestFiles.SalesCsv());
            var v = await DatasetApi.WaitForVersionAsync(Admin, datasetId, latest, "Ready", "Failed", "AwaitingMapping");
            v.GetProperty("status").GetString().Should().Be("Ready", v.ToString());
        }

        var dataset = await Admin.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{datasetId}");
        dataset.GetProperty("currentVersionId").GetGuid().Should().Be(latest);
        (await CountFactsAsync(datasetId)).Should().Be(3 * 3, "chỉ giữ dữ liệu 3 version Ready gần nhất");
    }

    [DockerFact]
    public async Task File_with_bad_rows_fails_and_keeps_current_version()
    {
        var (datasetId, currentId) = await ImportSalesAsync();
        var bad = DatasetTestFiles.Csv(DatasetTestFiles.Header,
            "08/03/2026,SP01,Áo,HN,1,100.000,50.000,",
            "31/02/2026,SP01,Áo,HN,1,abc,50.000,");

        var versionId = await DatasetApi.UploadOkAsync(Admin, datasetId, bad);
        var failed = await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "Failed", "Ready");

        failed.GetProperty("status").GetString().Should().Be("Failed");
        var report = failed.GetProperty("errorReport");
        report.GetProperty("totalErrors").GetInt32().Should().Be(2);
        var errors = report.GetProperty("errors").EnumerateArray().ToList();
        errors.Should().OnlyContain(e => e.GetProperty("row").GetInt32() == 3);
        errors.Select(e => e.GetProperty("column").GetString()).Should().BeEquivalentTo(["Ngày", "Doanh thu"]);
        var dataset = await Admin.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{datasetId}");
        dataset.GetProperty("currentVersionId").GetGuid().Should().Be(currentId);
        (await CountFactsAsync(datasetId, versionId)).Should().Be(0);
    }

    [DockerFact]
    public async Task Xlsx_file_is_imported()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);
        var xlsx = DatasetTestFiles.Xlsx(sheet =>
        {
            sheet.Cell(1, 1).Value = "Ngày";
            sheet.Cell(1, 2).Value = "Doanh thu";
            sheet.Cell(2, 1).Value = new DateTime(2026, 3, 5);
            sheet.Cell(2, 2).Value = 1500000;
            sheet.Cell(3, 1).Value = new DateTime(2026, 3, 6);
            sheet.Cell(3, 2).Value = 2500000.75;
        });
        var versionId = await DatasetApi.UploadOkAsync(Admin, datasetId, xlsx, "doanh-so.xlsx");
        await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "AwaitingMapping");

        (await Admin.PostAsJsonAsync($"/api/v1/datasets/{datasetId}/versions/{versionId}/mapping", new
        {
            culture = "vi-VN",
            columns = new Dictionary<string, string> { ["txn_date"] = "Ngày", ["revenue"] = "Doanh thu" }
        })).StatusCode.Should().Be(HttpStatusCode.Accepted);
        var ready = await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "Ready", "Failed");

        ready.GetProperty("status").GetString().Should().Be("Ready", ready.ToString());
        ready.GetProperty("rowCount").GetInt32().Should().Be(2);
        var preview = await Admin.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{datasetId}/preview");
        preview.GetProperty("rows")[1].GetProperty("revenue").GetDecimal().Should().Be(2500000.75m);
    }

    [DockerFact]
    public async Task Imported_rows_are_protected_by_row_level_security()
    {
        var (datasetId, _) = await ImportSalesAsync();

        (await CountFactsAsync(datasetId, tenant: ApiFactory.TenantB)).Should().Be(0);
        (await CountFactsAsync(datasetId, tenant: ApiFactory.TenantA)).Should().Be(3);
        (await OtherTenant.GetAsync($"/api/v1/datasets/{datasetId}/preview")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [DockerFact]
    public async Task Mapping_errors_and_state_conflicts()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);
        var versionId = await DatasetApi.UploadOkAsync(Admin, datasetId, DatasetTestFiles.SalesCsv());
        await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "AwaitingMapping");
        var url = $"/api/v1/datasets/{datasetId}/versions/{versionId}/mapping";

        var invalid = await Admin.PostAsJsonAsync(url,
            new { columns = new Dictionary<string, string> { ["txn_date"] = "Ngày" } });
        invalid.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        (await Viewer.PostAsJsonAsync(url, Mapping())).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await Admin.PostAsJsonAsync(url, Mapping())).StatusCode.Should().Be(HttpStatusCode.Accepted);
        (await Admin.PostAsJsonAsync(url, Mapping())).StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [DockerFact]
    public async Task Redelivered_import_message_does_not_duplicate_rows()
    {
        var (datasetId, versionId) = await ImportSalesAsync();

        await factory.Services.GetRequiredService<IBus>()
            .Publish(new DatasetImportRequested(ApiFactory.TenantA, datasetId, versionId));
        await Task.Delay(TimeSpan.FromSeconds(2));

        (await CountFactsAsync(datasetId)).Should().Be(3);
    }

    [DockerFact]
    public async Task Infrastructure_failure_marks_version_failed_after_retries()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);
        var versionId = Guid.NewGuid();
        await using (var admin = new NpgsqlConnection(factory.AdminConnectionString))
        {
            await admin.OpenAsync();
            // Version đang Importing nhưng blob không tồn tại → lỗi S3 → retry → Fault → Failed.
            await using var insert = new NpgsqlCommand("""
                INSERT INTO dataset_versions (id, tenant_id, dataset_id, file_path, original_file_name, file_size, format,
                    status, mapping_json, created_by, created_at)
                VALUES (@id, @tenant, @dataset, 'missing/file.csv', 'a.csv', 1, 'Csv', 3,
                    '{"culture":"vi-VN","columns":{"txn_date":"Ngày","revenue":"Doanh thu"},"extraColumns":[]}'::jsonb,
                    @tenant, now())
                """, admin);
            insert.Parameters.AddWithValue("id", versionId);
            insert.Parameters.AddWithValue("tenant", ApiFactory.TenantA);
            insert.Parameters.AddWithValue("dataset", datasetId);
            await insert.ExecuteNonQueryAsync();
        }

        await factory.Services.GetRequiredService<IBus>()
            .Publish(new DatasetImportRequested(ApiFactory.TenantA, datasetId, versionId));
        var failed = await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "Failed");

        failed.GetProperty("errorReport").GetProperty("message").GetString().Should().Contain("Lỗi hệ thống");
    }

    /// <summary>Đếm fact_sales của dataset (hoặc một version) bằng role owner, hoặc bằng role app trong một tenant.</summary>
    private async Task<long> CountFactsAsync(Guid datasetId, Guid? versionId = null, Guid? tenant = null)
    {
        await using var connection = new NpgsqlConnection(
            tenant is null ? factory.AdminConnectionString : factory.AppConnectionString);
        await connection.OpenAsync();
        if (tenant is not null)
        {
            await using var set = new NpgsqlCommand("SELECT set_config('app.tenant_id', @t, false)", connection);
            set.Parameters.AddWithValue("t", tenant.Value.ToString());
            await set.ExecuteNonQueryAsync();
        }
        await using var command = new NpgsqlCommand("""
            SELECT count(*) FROM fact_sales f
            WHERE f.dataset_version_id IN (SELECT id FROM dataset_versions WHERE dataset_id = @dataset)
              AND (@version::uuid IS NULL OR f.dataset_version_id = @version)
            """, connection);
        command.Parameters.AddWithValue("dataset", datasetId);
        command.Parameters.Add(new NpgsqlParameter("version", NpgsqlDbType.Uuid) { Value = (object?)versionId ?? DBNull.Value });
        return (long)(await command.ExecuteScalarAsync())!;
    }

    [DockerFact]
    public async Task Deleting_dataset_removes_rows_and_files()
    {
        var (datasetId, _) = await ImportSalesAsync();
        (await CountBlobsAsync(datasetId)).Should().Be(1);

        (await Admin.DeleteAsync($"/api/v1/datasets/{datasetId}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await Admin.GetAsync($"/api/v1/datasets/{datasetId}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        for (var i = 0; i < 100 && (await CountFactsAsync(datasetId) > 0 || await CountBlobsAsync(datasetId) > 0); i++)
            await Task.Delay(200);

        (await CountFactsAsync(datasetId)).Should().Be(0);
        (await CountBlobsAsync(datasetId)).Should().Be(0);
    }

    private async Task<int> CountBlobsAsync(Guid datasetId)
    {
        var s3 = factory.Services.GetRequiredService<IAmazonS3>();
        var bucket = factory.Services.GetRequiredService<IOptions<StorageOptions>>().Value.Bucket;
        var page = await s3.ListObjectsV2Async(new ListObjectsV2Request
        {
            BucketName = bucket,
            Prefix = DatasetBlobKeys.DatasetPrefix(ApiFactory.TenantA, datasetId)
        });
        return page.S3Objects?.Count ?? 0;
    }

    [DockerFact]
    public async Task Concurrent_uploads_to_one_dataset_accept_only_one()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ =>
            DatasetApi.UploadAsync(factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin),
                datasetId, DatasetTestFiles.SalesCsv(), "sales.csv")));

        responses.Select(r => r.StatusCode).Should().ContainSingle(c => c == HttpStatusCode.Accepted);
        responses.Where(r => r.StatusCode != HttpStatusCode.Accepted).Select(r => r.StatusCode)
            .Should().OnlyContain(c => c == HttpStatusCode.Conflict);
    }

    [DockerFact]
    public async Task Database_rejects_a_second_busy_version_for_a_dataset()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);
        await using var admin = new NpgsqlConnection(factory.AdminConnectionString);
        await admin.OpenAsync();

        async Task InsertPendingAsync()
        {
            await using var insert = new NpgsqlCommand("""
                INSERT INTO dataset_versions (id, tenant_id, dataset_id, file_path, original_file_name, file_size, format,
                    status, created_by, created_at)
                VALUES (gen_random_uuid(), @tenant, @dataset, 'k', 'a.csv', 1, 'Csv', 0, @tenant, now())
                """, admin);
            insert.Parameters.AddWithValue("tenant", ApiFactory.TenantA);
            insert.Parameters.AddWithValue("dataset", datasetId);
            await insert.ExecuteNonQueryAsync();
        }

        await InsertPendingAsync();
        var act = InsertPendingAsync;

        (await act.Should().ThrowAsync<PostgresException>()).Which.SqlState.Should().Be(PostgresErrorCodes.UniqueViolation);
    }

    [DockerFact]
    public async Task Concurrent_mapping_confirmations_accept_only_one()
    {
        var datasetId = await DatasetApi.CreateAsync(Admin);
        var versionId = await DatasetApi.UploadOkAsync(Admin, datasetId, DatasetTestFiles.SalesCsv());
        await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "AwaitingMapping");

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ =>
            factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin)
                .PostAsJsonAsync($"/api/v1/datasets/{datasetId}/versions/{versionId}/mapping", Mapping())));

        responses.Select(r => r.StatusCode).Should().ContainSingle(c => c == HttpStatusCode.Accepted);
        responses.Where(r => r.StatusCode != HttpStatusCode.Accepted).Select(r => r.StatusCode)
            .Should().OnlyContain(c => c == HttpStatusCode.Conflict);
        await DatasetApi.WaitForVersionAsync(Admin, datasetId, versionId, "Ready");
    }
}
