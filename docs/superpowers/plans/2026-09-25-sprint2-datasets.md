# Sprint 2: Dataset import — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người dùng upload CSV/XLSX vào dataset, xác nhận mapping cột, Worker import vào `fact_sales` (tách tenant bằng EF filter + RLS thật).

**Architecture:** Api nhận file → MinIO + tạo `dataset_versions` + publish qua MassTransit EF Outbox. Worker (consumer nằm trong Infrastructure) phân tích header, gợi ý mapping, import bằng binary COPY vào bảng tạm rồi `INSERT … SELECT` sang `fact_sales`. Parsing thuần nằm trong Application để unit test. Ứng dụng kết nối Postgres bằng role không phải superuser để RLS có hiệu lực.

**Tech Stack:** .NET 9, EF Core 9 + Npgsql, MassTransit 8.5.10 (RabbitMQ + EF Outbox), AWSSDK.S3 4.x (MinIO), CsvHelper 33, ExcelDataReader 3.9, ClosedXML (chỉ trong test), xUnit + Testcontainers.

**Spec:** [`docs/superpowers/specs/2026-09-24-sprint2-datasets-design.md`](../specs/2026-09-24-sprint2-datasets-design.md)

## Global Constraints

- Mọi lệnh chạy trong `backend/`. Build: `dotnet build --nologo -v quiet`; test: `dotnet test --nologo`.
- **Không chạy `git commit`.** Cuối mỗi task: build + toàn bộ test xanh, rồi đưa người dùng commit message (conventional commits tiếng Anh, kết thúc bằng `Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>`).
- Comment, message lỗi, nhãn UI viết **tiếng Việt**; tên code tiếng Anh; theo style sẵn có (file-scoped namespace, primary constructor, handler `internal sealed`, record DTO, validator FluentValidation).
- Version package: MassTransit / MassTransit.RabbitMQ / MassTransit.EntityFrameworkCore **8.5.10** (không dùng 9.x — thương mại); AWSSDK.S3 **4.0.103.4**; CsvHelper **33.1.0**; ExcelDataReader **3.9.0**; ClosedXML **0.105.1** (test); Testcontainers.RabbitMq / Testcontainers.Minio **4.15.0**. Khai báo trong `Directory.Packages.props`.
- Giới hạn (`DatasetLimits`): file ≤ 50MB (52_428_800 byte), ≤ 1.000.000 dòng, ≤ 200 cột, ô text ≤ 500 ký tự, lưu tối đa 1000 lỗi, 20 dòng mẫu, giữ 3 version Ready, xlsx giải nén ≤ 500MB.
- Trường chuẩn: `txn_date` (bắt buộc), `revenue` (bắt buộc), `product_code, product_name, category, region, channel, customer_segment, quantity, cost, discount`.
- Quyền: đọc `dataset.read`, ghi `dataset.write`. Dataset tenant khác → 404.
- Migration: `dotnet ef migrations add <Tên> -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure -o Persistence/Migrations`; sau mỗi task `dotnet ef migrations has-pending-model-changes -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure` phải báo không có thay đổi.
- Sau mỗi task chạy `dotnet list package --vulnerable --include-transitive` — không được có package lỗ hổng.

## Review Focus

1. **Kestrel thật chặn body > 30MB mặc định** — TestServer không áp giới hạn này. File 40MB qua Kestrel phải được `202`, 51MB phải `413`. Kiểm tra tay bằng curl ở Task 5, Step 9.
2. **Excel có ô tiêu đề trống ở cuối và dòng trống giữa dữ liệu** (rất hay gặp khi sheet đã từng được định dạng) — tiêu đề trống cuối bị cắt, dòng trống bị bỏ qua, không thành lỗi. Test: `XlsxReader_trims_trailing_blank_headers_and_keeps_blank_rows_detectable` (Task 3).
3. **CSV xuất từ Excel tiếng Việt: dấu `;` + UTF-8 BOM** — phải đọc đúng. Test: `CsvReader_detects_semicolon_and_strips_bom` (Task 3).
4. **Số tiền có đơn vị và dấu chấm hàng nghìn** (`1.500.000 đ`, `1.500`) — vi-VN hiểu là 1500000 / 1500. Test trong `NumberValueParserTests` (Task 3).
5. **Message import bị giao lại sau khi đã Ready** (retry/redelivery) — không import trùng. Test: `Redelivered_import_message_does_not_duplicate_rows` (Task 6).

---

## File Structure

```
src/ProfitBrain.Domain/Datasets/
  DatasetEnums.cs            DatasetFileFormat, DatasetVersionStatus
  DatasetSchema.cs           DatasetSchema, DetectedColumns, RowError, ImportErrorReport
  DatasetFields.cs           Danh mục trường chuẩn
  Dataset.cs, DatasetVersion.cs (state machine), FactSale.cs (read model)
src/ProfitBrain.Contracts/
  ITenantMessage.cs, Datasets/DatasetMessages.cs
src/ProfitBrain.Application/
  Abstractions/IBlobStorage.cs, IEventPublisher.cs; IApplicationDbContext (+3 DbSet)
  Common/Exceptions/AppExceptions.cs (+PayloadTooLargeException)
  Datasets/DatasetLimits.cs, DatasetBlobKeys.cs
  Datasets/Parsing/  TextNormalizer, MappingSuggester, DateValueParser, NumberValueParser, CellText,
                     RowMapper (+FactRow), ImportErrorCollector, FileSignature, SchemaRules, HeaderRules,
                     DatasetAnalysis, ITabularFileReader, InvalidDatasetFileException
  Datasets/DatasetFeatures.cs         List/Create/Get/Delete/UpdateSchema/Fields
  Datasets/DatasetVersionFeatures.cs  Upload/ListVersions/GetVersion/ConfirmMapping
  Datasets/DatasetPreviewFeature.cs   Preview
src/ProfitBrain.Infrastructure/
  Persistence/JsonColumn.cs, RowLevelSecurity.cs, TenantConnectionInterceptor.cs, DatabaseMigrator.cs
  Persistence/Configurations/DatasetConfigurations.cs
  Persistence/Migrations/…AddDatasets, …AddMessagingOutbox
  Storage/StorageOptions.cs, S3BlobStorage.cs, S3HealthCheck.cs, BucketInitializer.cs, StorageSetup.cs
  Messaging/MessagingOptions.cs, MessagingSetup.cs, MassTransitEventPublisher.cs, TenantConsumeFilter.cs
  Tenancy/MessageTenantContext.cs
  Datasets/Files/ CsvTabularFileReader, XlsxTabularFileReader, XlsxSafety, TabularFileReaderFactory, TempFile
  Datasets/FactSalesBulkWriter.cs
  Datasets/Consumers/ DatasetUploadedConsumer, DatasetImportRequestedConsumer, DatasetDeletedConsumer, DatasetFaultConsumer
  Datasets/DatasetWorkerSetup.cs
src/ProfitBrain.Api/Endpoints/DatasetEndpoints.cs (+ ApiEndpoints, GlobalExceptionHandler, Program, appsettings)
src/ProfitBrain.Worker/Program.cs, appsettings*.json
src/ProfitBrain.Identity/Seed/StartupSeeder.cs
tests/ProfitBrain.UnitTests/Datasets/*.cs, Support/TestApp.cs
tests/ProfitBrain.IntegrationTests/Support/{ApiFactory,IdentityFactory,WorkerHost,DatasetTestFiles,DatasetApi}.cs
tests/ProfitBrain.IntegrationTests/{RowLevelSecurityTests,InfrastructureTests,DatasetApiTests,DatasetImportTests}.cs
```

---

### Task 1: Domain, bảng dataset, RLS và role ứng dụng

**Files:**
- Create: `src/ProfitBrain.Domain/Datasets/DatasetEnums.cs`, `DatasetSchema.cs`, `DatasetFields.cs`, `Dataset.cs`, `DatasetVersion.cs`, `FactSale.cs`
- Create: `src/ProfitBrain.Infrastructure/Persistence/JsonColumn.cs`, `RowLevelSecurity.cs`, `TenantConnectionInterceptor.cs`, `DatabaseMigrator.cs`, `Configurations/DatasetConfigurations.cs`
- Create: migration `AddDatasets`
- Modify: `src/ProfitBrain.Application/Abstractions/IApplicationDbContext.cs`, `src/ProfitBrain.Infrastructure/Persistence/AppDbContext.cs`, `DependencyInjection.cs`, `DesignTimeDbContextFactory.cs`, `src/ProfitBrain.Identity/Seed/StartupSeeder.cs`, `.env.example`, `.env`
- Modify: `tests/ProfitBrain.IntegrationTests/Support/ApiFactory.cs`, `IdentityFactory.cs`
- Test: `tests/ProfitBrain.UnitTests/Datasets/DatasetVersionTests.cs`, `tests/ProfitBrain.IntegrationTests/RowLevelSecurityTests.cs`

**Interfaces:**
- Produces: `Dataset`, `DatasetVersion` (methods `StartAnalysis`, `CompleteAnalysis(DetectedColumns, DatasetSchema?)`, `ConfirmMapping`, `MarkReady`, `MarkFailed`, `MarkPurged`, `IsInProgress`, `IsBusy`), `FactSale`, `DatasetSchema(Culture, DateFormat, Columns, ExtraColumns)`, `DetectedColumns(Headers, SuggestedMapping, SampleRows)`, `ImportErrorReport(TotalErrors, Message, Errors)` + `FileError(msg)`, `RowError(Row, Column, Value, Message)`, `DatasetFields`; `IApplicationDbContext.Datasets/DatasetVersions/FactSales`; `TenantConnectionInterceptor.ApplyAsync(DbConnection, CancellationToken)`; `DatabaseMigrator.MigrateAsync(string adminConnectionString, string appConnectionString, CancellationToken)`; `ApiFactory.AppConnectionString`, `ApiFactory.AdminConnectionString`.

- [ ] **Step 1: Domain — enum, schema record, danh mục trường**

`src/ProfitBrain.Domain/Datasets/DatasetEnums.cs`
```csharp
namespace ProfitBrain.Domain.Datasets;

public enum DatasetFileFormat
{
    Csv,
    Xlsx
}

public enum DatasetVersionStatus : short
{
    Pending = 0,
    Analyzing = 1,
    AwaitingMapping = 2,
    Importing = 3,
    Ready = 4,
    Failed = 5
}
```

`src/ProfitBrain.Domain/Datasets/DatasetSchema.cs`
```csharp
namespace ProfitBrain.Domain.Datasets;

/// <summary>
/// Mapping cột trong file → trường chuẩn (lưu jsonb). <see cref="Columns"/>: key là trường chuẩn (vd. <c>revenue</c>),
/// value là tên cột trong file. <see cref="ExtraColumns"/>: cột lưu nguyên văn vào <c>fact_sales.extra</c>.
/// </summary>
public sealed record DatasetSchema(
    string Culture,
    string? DateFormat,
    IReadOnlyDictionary<string, string> Columns,
    IReadOnlyList<string> ExtraColumns)
{
    public const string DefaultCulture = "vi-VN";
}

/// <summary>Kết quả phân tích file: tiêu đề, mapping gợi ý và vài dòng mẫu (dạng text) cho màn hình mapping.</summary>
public sealed record DetectedColumns(
    IReadOnlyList<string> Headers,
    DatasetSchema SuggestedMapping,
    IReadOnlyList<IReadOnlyList<string?>> SampleRows);

/// <param name="Row">Số dòng trong file (dòng tiêu đề = 1).</param>
public sealed record RowError(int Row, string? Column, string? Value, string Message);

/// <summary>Báo cáo lỗi của một version: lỗi cấp file (<see cref="Message"/>) hoặc lỗi từng dòng.</summary>
public sealed record ImportErrorReport(int TotalErrors, string? Message, IReadOnlyList<RowError> Errors)
{
    public static ImportErrorReport FileError(string message) => new(0, message, []);
}
```

`src/ProfitBrain.Domain/Datasets/DatasetFields.cs`
```csharp
namespace ProfitBrain.Domain.Datasets;

public enum DatasetFieldType
{
    Date,
    Decimal,
    Text
}

public sealed record DatasetField(string Key, DatasetFieldType Type, bool Required, string Label);

/// <summary>Các trường chuẩn của <c>fact_sales</c> mà cột trong file có thể map vào.</summary>
public static class DatasetFields
{
    public const string TxnDate = "txn_date";
    public const string Revenue = "revenue";
    public const string ProductCode = "product_code";
    public const string ProductName = "product_name";
    public const string Category = "category";
    public const string Region = "region";
    public const string Channel = "channel";
    public const string CustomerSegment = "customer_segment";
    public const string Quantity = "quantity";
    public const string Cost = "cost";
    public const string Discount = "discount";

    public static readonly IReadOnlyList<DatasetField> All =
    [
        new(TxnDate, DatasetFieldType.Date, true, "Ngày giao dịch"),
        new(Revenue, DatasetFieldType.Decimal, true, "Doanh thu"),
        new(ProductCode, DatasetFieldType.Text, false, "Mã sản phẩm"),
        new(ProductName, DatasetFieldType.Text, false, "Tên sản phẩm"),
        new(Category, DatasetFieldType.Text, false, "Danh mục"),
        new(Region, DatasetFieldType.Text, false, "Khu vực"),
        new(Channel, DatasetFieldType.Text, false, "Kênh bán"),
        new(CustomerSegment, DatasetFieldType.Text, false, "Phân khúc khách hàng"),
        new(Quantity, DatasetFieldType.Decimal, false, "Số lượng"),
        new(Cost, DatasetFieldType.Decimal, false, "Giá vốn"),
        new(Discount, DatasetFieldType.Decimal, false, "Chiết khấu")
    ];

    public static DatasetField? Find(string key) => All.FirstOrDefault(f => f.Key == key);
}
```

- [ ] **Step 2: Viết test state machine của `DatasetVersion` (fail vì chưa có class)**

`tests/ProfitBrain.UnitTests/Datasets/DatasetVersionTests.cs`
```csharp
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
        if (status != DatasetVersionStatus.Pending) { version.StartAnalysis(Now); version.CompleteAnalysis(Detected, null); }
        if (status == DatasetVersionStatus.Importing) version.ConfirmMapping(Mapping);

        version.IsInProgress.Should().Be(inProgress);
        version.IsBusy.Should().Be(busy);
    }
}
```

Run: `dotnet test tests/ProfitBrain.UnitTests --filter DatasetVersionTests` → FAIL (build error: `DatasetVersion` không tồn tại).

- [ ] **Step 3: Entity `Dataset`, `DatasetVersion`, `FactSale`**

`src/ProfitBrain.Domain/Datasets/Dataset.cs`
```csharp
using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Datasets;

public class Dataset : ITenantOwned
{
    public const string UploadSource = "Upload";

    private Dataset() { }

    public Dataset(Guid tenantId, string name, string? description, Guid createdBy, DateTimeOffset now)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        Id = Guid.NewGuid();
        TenantId = tenantId;
        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        SourceType = UploadSource;
        CreatedBy = createdBy;
        CreatedAt = now;
        UpdatedAt = now;
    }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public string Name { get; private set; } = null!;
    public string? Description { get; private set; }
    public string SourceType { get; private set; } = null!;
    public DatasetSchema? Schema { get; private set; }
    public Guid? CurrentVersionId { get; private set; }
    public Guid CreatedBy { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset UpdatedAt { get; private set; }
    public DateTimeOffset? DeletedAt { get; private set; }

    public void UpdateSchema(DatasetSchema schema, DateTimeOffset now)
    {
        Schema = schema;
        UpdatedAt = now;
    }

    public void SetCurrentVersion(Guid versionId, DateTimeOffset now)
    {
        CurrentVersionId = versionId;
        UpdatedAt = now;
    }

    public void Delete(DateTimeOffset now)
    {
        DeletedAt ??= now;
        UpdatedAt = now;
    }
}
```

`src/ProfitBrain.Domain/Datasets/DatasetVersion.cs`
```csharp
using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Datasets;

/// <summary>
/// Một lần upload file vào dataset. Vòng đời:
/// Pending → Analyzing → AwaitingMapping → Importing → Ready, hoặc Analyzing → Importing khi mapping đã lưu khớp header.
/// Bất kỳ bước nào lỗi → Failed.
/// </summary>
public class DatasetVersion : ITenantOwned
{
    private DatasetVersion() { }

    public DatasetVersion(Guid id, Guid tenantId, Guid datasetId, string filePath, string originalFileName, long fileSize,
        DatasetFileFormat format, Guid createdBy, DateTimeOffset now)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(filePath);
        ArgumentException.ThrowIfNullOrWhiteSpace(originalFileName);
        Id = id;
        TenantId = tenantId;
        DatasetId = datasetId;
        FilePath = filePath;
        OriginalFileName = originalFileName;
        FileSize = fileSize;
        Format = format;
        Status = DatasetVersionStatus.Pending;
        CreatedBy = createdBy;
        CreatedAt = now;
    }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid DatasetId { get; private set; }
    public string FilePath { get; private set; } = null!;
    public string OriginalFileName { get; private set; } = null!;
    public long FileSize { get; private set; }
    public DatasetFileFormat Format { get; private set; }
    public DatasetVersionStatus Status { get; private set; }
    public DetectedColumns? DetectedColumns { get; private set; }
    public DatasetSchema? Mapping { get; private set; }
    public int? RowCount { get; private set; }
    public ImportErrorReport? ErrorReport { get; private set; }
    public Guid CreatedBy { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? StartedAt { get; private set; }
    public DateTimeOffset? CompletedAt { get; private set; }
    public DateTimeOffset? PurgedAt { get; private set; }

    /// <summary>Chưa kết thúc (chưa Ready/Failed).</summary>
    public bool IsInProgress => Status is DatasetVersionStatus.Pending or DatasetVersionStatus.Analyzing
        or DatasetVersionStatus.AwaitingMapping or DatasetVersionStatus.Importing;

    /// <summary>Worker đang hoặc sắp xử lý file — không cho upload chồng hay xóa dataset.</summary>
    public bool IsBusy => Status is DatasetVersionStatus.Pending or DatasetVersionStatus.Analyzing
        or DatasetVersionStatus.Importing;

    public void StartAnalysis(DateTimeOffset now)
    {
        Ensure(DatasetVersionStatus.Pending);
        Status = DatasetVersionStatus.Analyzing;
        StartedAt = now;
    }

    /// <param name="autoMapping">Mapping đã lưu của dataset nếu khớp header → import luôn; null → chờ người dùng xác nhận.</param>
    public void CompleteAnalysis(DetectedColumns detected, DatasetSchema? autoMapping)
    {
        Ensure(DatasetVersionStatus.Analyzing);
        DetectedColumns = detected;
        if (autoMapping is null)
        {
            Status = DatasetVersionStatus.AwaitingMapping;
        }
        else
        {
            Mapping = autoMapping;
            Status = DatasetVersionStatus.Importing;
        }
    }

    public void ConfirmMapping(DatasetSchema mapping)
    {
        Ensure(DatasetVersionStatus.AwaitingMapping);
        Mapping = mapping;
        Status = DatasetVersionStatus.Importing;
    }

    public void MarkReady(int rowCount, DateTimeOffset now)
    {
        Ensure(DatasetVersionStatus.Importing);
        RowCount = rowCount;
        ErrorReport = null;
        Status = DatasetVersionStatus.Ready;
        CompletedAt = now;
    }

    public void MarkFailed(ImportErrorReport report, DateTimeOffset now)
    {
        if (!IsInProgress)
            throw new InvalidOperationException($"Version đã kết thúc ở trạng thái {Status}.");
        ErrorReport = report;
        Status = DatasetVersionStatus.Failed;
        CompletedAt = now;
    }

    /// <summary>Dữ liệu fact_sales của version đã bị xóa (version cũ hoặc dataset bị xóa).</summary>
    public void MarkPurged(DateTimeOffset now) => PurgedAt ??= now;

    private void Ensure(DatasetVersionStatus expected)
    {
        if (Status != expected)
            throw new InvalidOperationException($"Version đang ở trạng thái {Status}, cần {expected}.");
    }
}
```

`src/ProfitBrain.Domain/Datasets/FactSale.cs`
```csharp
using ProfitBrain.Domain.Common;

namespace ProfitBrain.Domain.Datasets;

/// <summary>Một dòng dữ liệu bán hàng đã chuẩn hóa. Chỉ đọc qua EF; Worker ghi bằng COPY.</summary>
public class FactSale : ITenantOwned
{
    private FactSale() { }

    public long Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid DatasetVersionId { get; private set; }
    public DateOnly TxnDate { get; private set; }
    public string? ProductCode { get; private set; }
    public string? ProductName { get; private set; }
    public string? Category { get; private set; }
    public string? Region { get; private set; }
    public string? Channel { get; private set; }
    public string? CustomerSegment { get; private set; }
    public decimal? Quantity { get; private set; }
    public decimal Revenue { get; private set; }
    public decimal? Cost { get; private set; }
    public decimal? Discount { get; private set; }

    /// <summary>jsonb: cột bổ sung do người dùng chọn giữ lại.</summary>
    public string? Extra { get; private set; }
}
```

Run: `dotnet test tests/ProfitBrain.UnitTests --filter DatasetVersionTests` → PASS (5 test, Theory 3 case).

- [ ] **Step 4: EF mapping, query filter, `IApplicationDbContext`**

`src/ProfitBrain.Application/Abstractions/IApplicationDbContext.cs` — thêm `using ProfitBrain.Domain.Datasets;` và:
```csharp
    DbSet<Dataset> Datasets { get; }
    DbSet<DatasetVersion> DatasetVersions { get; }
    DbSet<FactSale> FactSales { get; }
```

`src/ProfitBrain.Infrastructure/Persistence/JsonColumn.cs`
```csharp
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace ProfitBrain.Infrastructure.Persistence;

/// <summary>Lưu record/value object thành cột jsonb (System.Text.Json, camelCase; key của dictionary giữ nguyên).</summary>
internal static class JsonColumn
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public static PropertyBuilder<T?> IsJson<T>(this PropertyBuilder<T?> property) where T : class =>
        property.HasConversion(new JsonValueConverter<T>(), new JsonValueComparer<T>()).HasColumnType("jsonb");

    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);

    public static T Deserialize<T>(string json) => JsonSerializer.Deserialize<T>(json, Options)!;

    private sealed class JsonValueConverter<T>() : ValueConverter<T, string>(
        v => Serialize(v), s => Deserialize<T>(s)) where T : class;

    private sealed class JsonValueComparer<T>() : ValueComparer<T>(
        (a, b) => Serialize(a) == Serialize(b),
        v => Serialize(v).GetHashCode(),
        v => Deserialize<T>(Serialize(v))) where T : class;
}
```

`src/ProfitBrain.Infrastructure/Persistence/Configurations/DatasetConfigurations.cs`
```csharp
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Domain.Tenants;

namespace ProfitBrain.Infrastructure.Persistence.Configurations;

internal sealed class DatasetConfiguration : IEntityTypeConfiguration<Dataset>
{
    public void Configure(EntityTypeBuilder<Dataset> b)
    {
        b.ToTable("datasets");
        b.Property(d => d.Id).ValueGeneratedNever();
        b.Property(d => d.Name).HasMaxLength(200).IsRequired();
        b.Property(d => d.Description).HasMaxLength(1000);
        b.Property(d => d.SourceType).HasMaxLength(30).IsRequired();
        b.Property(d => d.Schema).IsJson().HasColumnName("schema_json");
        // Tên duy nhất trong tenant, không tính dataset đã xóa mềm.
        b.HasIndex(d => new { d.TenantId, d.Name }).IsUnique().HasFilter("deleted_at IS NULL");
        b.HasOne<Tenant>().WithMany().HasForeignKey(d => d.TenantId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class DatasetVersionConfiguration : IEntityTypeConfiguration<DatasetVersion>
{
    public void Configure(EntityTypeBuilder<DatasetVersion> b)
    {
        b.ToTable("dataset_versions");
        b.Property(v => v.Id).ValueGeneratedNever();
        b.Property(v => v.FilePath).IsRequired();
        b.Property(v => v.OriginalFileName).HasMaxLength(255).IsRequired();
        b.Property(v => v.Format).HasConversion<string>().HasMaxLength(10);
        b.Property(v => v.Status).HasConversion<short>();
        b.Property(v => v.DetectedColumns).IsJson();
        b.Property(v => v.Mapping).IsJson().HasColumnName("mapping_json");
        b.Property(v => v.ErrorReport).IsJson();
        b.HasIndex(v => new { v.TenantId, v.DatasetId, v.CreatedAt });
        b.HasOne<Dataset>().WithMany().HasForeignKey(v => v.DatasetId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class FactSaleConfiguration : IEntityTypeConfiguration<FactSale>
{
    public void Configure(EntityTypeBuilder<FactSale> b)
    {
        b.ToTable("fact_sales");
        b.HasKey(f => f.Id);
        b.Property(f => f.Id).UseIdentityByDefaultColumn();
        foreach (var text in new[] { nameof(FactSale.ProductCode), nameof(FactSale.ProductName), nameof(FactSale.Category),
                     nameof(FactSale.Region), nameof(FactSale.Channel), nameof(FactSale.CustomerSegment) })
            b.Property(text).HasMaxLength(500);
        b.Property(f => f.Quantity).HasPrecision(18, 4);
        b.Property(f => f.Revenue).HasPrecision(18, 2);
        b.Property(f => f.Cost).HasPrecision(18, 2);
        b.Property(f => f.Discount).HasPrecision(18, 2);
        b.Property(f => f.Extra).HasColumnType("jsonb");
        // Mọi truy vấn KPI lọc theo version hiện hành → dataset_version_id đứng ngay sau tenant_id.
        b.HasIndex(f => new { f.TenantId, f.DatasetVersionId, f.TxnDate });
        b.HasIndex(f => new { f.TenantId, f.DatasetVersionId, f.ProductCode });
        b.HasIndex(f => new { f.TenantId, f.DatasetVersionId, f.Region });
        b.HasOne<DatasetVersion>().WithMany().HasForeignKey(f => f.DatasetVersionId).OnDelete(DeleteBehavior.Cascade);
    }
}
```

`src/ProfitBrain.Infrastructure/Persistence/AppDbContext.cs` — thêm `using ProfitBrain.Domain.Datasets;`, 3 DbSet và filter sau các filter hiện có:
```csharp
    public DbSet<Dataset> Datasets => Set<Dataset>();
    public DbSet<DatasetVersion> DatasetVersions => Set<DatasetVersion>();
    public DbSet<FactSale> FactSales => Set<FactSale>();
```
```csharp
        builder.Entity<Dataset>().HasQueryFilter(d =>
            d.DeletedAt == null && (!TenantFilterEnabled || d.TenantId == CurrentTenantId));
        builder.Entity<DatasetVersion>().HasQueryFilter(v => !TenantFilterEnabled || v.TenantId == CurrentTenantId);
        builder.Entity<FactSale>().HasQueryFilter(f => !TenantFilterEnabled || f.TenantId == CurrentTenantId);
```

- [ ] **Step 5: Interceptor đặt `app.tenant_id` và SQL RLS**

`src/ProfitBrain.Infrastructure/Persistence/TenantConnectionInterceptor.cs`
```csharp
using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Persistence;

/// <summary>
/// Đặt biến phiên <c>app.tenant_id</c> mỗi khi mở connection để policy RLS lọc theo tenant (lớp phòng thủ thứ hai
/// sau Global Query Filter). Npgsql reset trạng thái phiên khi trả connection về pool nên giá trị không rò sang request khác.
/// </summary>
internal sealed class TenantConnectionInterceptor(ITenantContext tenant) : DbConnectionInterceptor
{
    public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData eventData) =>
        ApplyAsync(connection, CancellationToken.None).GetAwaiter().GetResult();

    public override Task ConnectionOpenedAsync(DbConnection connection, ConnectionEndEventData eventData,
        CancellationToken cancellationToken = default) => ApplyAsync(connection, cancellationToken);

    /// <summary>Gọi lại khi tenant được xác định sau lúc connection đã mở (vd. consumer của Worker).</summary>
    public async Task ApplyAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        if (!tenant.IsFilterEnabled || tenant.TenantId is not { } tenantId)
            return;

        await using var command = connection.CreateCommand();
        command.CommandText = $"SELECT set_config('{RowLevelSecurity.SettingName}', @tenant, false)";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "tenant";
        parameter.Value = tenantId.ToString();
        command.Parameters.Add(parameter);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }
}
```

`src/ProfitBrain.Infrastructure/Persistence/RowLevelSecurity.cs`
```csharp
namespace ProfitBrain.Infrastructure.Persistence;

/// <summary>SQL bật RLS theo tenant cho bảng dữ liệu kinh doanh (dùng trong migration).</summary>
internal static class RowLevelSecurity
{
    public const string SettingName = "app.tenant_id";

    // NULLIF: sau DISCARD ALL biến phiên trả về chuỗi rỗng chứ không phải NULL; ép '' sang uuid sẽ lỗi.
    private const string TenantPredicate = $"tenant_id = NULLIF(current_setting('{SettingName}', true), '')::uuid";

    public static string Enable(string table) => $"""
        ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE {table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY tenant_isolation ON {table} USING ({TenantPredicate}) WITH CHECK ({TenantPredicate});
        """;

    public static string Disable(string table) => $"""
        DROP POLICY IF EXISTS tenant_isolation ON {table};
        ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY;
        ALTER TABLE {table} DISABLE ROW LEVEL SECURITY;
        """;
}
```

`src/ProfitBrain.Infrastructure/DependencyInjection.cs` — đổi đăng ký DbContext:
```csharp
        services.AddScoped<TenantConnectionInterceptor>();
        services.AddDbContext<AppDbContext>((sp, options) =>
        {
            ConfigureDbContext(options, postgres);
            options.AddInterceptors(sp.GetRequiredService<TenantConnectionInterceptor>());
        });
```
và đổi `internal static void ConfigureDbContext` thành `public static void ConfigureDbContext` (Identity seeder và test dùng lại).

- [ ] **Step 6: Tạo và chỉnh migration `AddDatasets`**

Run: `dotnet tool restore && dotnet ef migrations add AddDatasets -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure -o Persistence/Migrations`

Kiểm tra file sinh ra có 3 bảng `datasets`, `dataset_versions`, `fact_sales`, cột `schema_json`, `mapping_json`, index filter `deleted_at IS NULL`. Cuối `Up(...)` thêm:
```csharp
            foreach (var table in new[] { "datasets", "dataset_versions", "fact_sales" })
                migrationBuilder.Sql(RowLevelSecurity.Enable(table));
```
Đầu `Down(...)` thêm:
```csharp
            foreach (var table in new[] { "datasets", "dataset_versions", "fact_sales" })
                migrationBuilder.Sql(RowLevelSecurity.Disable(table));
```

- [ ] **Step 7: Role ứng dụng + migrate bằng role owner**

`src/ProfitBrain.Infrastructure/Persistence/DatabaseMigrator.cs`
```csharp
using Microsoft.EntityFrameworkCore;
using Npgsql;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.Infrastructure.Persistence;

/// <summary>
/// Migrate bằng role owner rồi tạo/cập nhật role ứng dụng (không phải superuser) để RLS có hiệu lực.
/// Chỉ dùng ở Development và test; production chạy EF bundle bằng role owner, role app do DBA tạo.
/// </summary>
public static class DatabaseMigrator
{
    public static async Task MigrateAsync(string adminConnectionString, string appConnectionString,
        CancellationToken cancellationToken = default)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        DependencyInjection.ConfigureDbContext(options, adminConnectionString);
        await using (var db = new AppDbContext(options.Options, new SystemTenantContext()))
            await db.Database.MigrateAsync(cancellationToken);

        await EnsureAppRoleAsync(adminConnectionString, appConnectionString, cancellationToken);
    }

    private static async Task EnsureAppRoleAsync(string adminConnectionString, string appConnectionString,
        CancellationToken ct)
    {
        var admin = new NpgsqlConnectionStringBuilder(adminConnectionString);
        var app = new NpgsqlConnectionStringBuilder(appConnectionString);
        if (string.Equals(admin.Username, app.Username, StringComparison.Ordinal))
            return; // cấu hình cũ dùng chung một role: không tách
        if (string.IsNullOrEmpty(app.Username) || string.IsNullOrEmpty(app.Password))
            throw new InvalidOperationException("ConnectionStrings:Postgres phải có Username và Password của role ứng dụng.");

        await using var connection = new NpgsqlConnection(adminConnectionString);
        await connection.OpenAsync(ct);

        var exists = (bool)(await ScalarAsync(connection,
            "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = @name)", app.Username, null, ct))!;
        var roleSql = (string)(await ScalarAsync(connection,
            $"SELECT format('{(exists ? "ALTER" : "CREATE")} ROLE %I WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L', @name, @password)",
            app.Username, app.Password, ct))!;
        await ExecuteAsync(connection, roleSql, ct);

        var grantSql = (string)(await ScalarAsync(connection, """
            SELECT format(
              'GRANT CONNECT, TEMPORARY ON DATABASE %1$I TO %2$I;
               GRANT USAGE ON SCHEMA public TO %2$I;
               GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %2$I;
               GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %2$I;
               ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %2$I;
               ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %2$I;',
              current_database(), @name)
            """, app.Username, null, ct))!;
        await ExecuteAsync(connection, grantSql, ct);
    }

    private static async Task<object?> ScalarAsync(NpgsqlConnection connection, string sql, string name, string? password,
        CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddWithValue("name", name);
        if (password is not null)
            command.Parameters.AddWithValue("password", password);
        return await command.ExecuteScalarAsync(ct);
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(ct);
    }
}
```

`src/ProfitBrain.Identity/Seed/StartupSeeder.cs` — thêm `IConfiguration configuration` vào primary constructor; thay dòng migrate:
```csharp
        if (environment.IsDevelopment())
        {
            // Migrate bằng role owner; ứng dụng chạy bằng role thường để RLS có hiệu lực (quyết định D9).
            var app = configuration.GetConnectionString("Postgres")!;
            await DatabaseMigrator.MigrateAsync(configuration.GetConnectionString("PostgresAdmin") ?? app, app, cancellationToken);
        }
```

`src/ProfitBrain.Infrastructure/Persistence/DesignTimeDbContextFactory.cs` — ưu tiên role owner:
```csharp
        var connectionString = Environment.GetEnvironmentVariable("ConnectionStrings__PostgresAdmin")
            ?? Environment.GetEnvironmentVariable("ConnectionStrings__Postgres")
            ?? "Host=localhost;Port=5432;Database=profitbrain";
```

`.env.example` — thay khối PostgreSQL:
```
# ---- PostgreSQL ----
POSTGRES_DB=profitbrain
# Role owner (superuser do image postgres tạo): chỉ dùng để migrate. Identity tự migrate khi chạy Development.
POSTGRES_USER=profitbrain
POSTGRES_PASSWORD=change-me
# Role ứng dụng, không phải superuser → RLS có hiệu lực. Identity tạo/cập nhật role này khi chạy Development.
POSTGRES_APP_USER=profitbrain_app
POSTGRES_APP_PASSWORD=change-me-app
# Cổng host của Postgres trong docker-compose. Dùng 5433 để không đụng Postgres cài sẵn trên máy (thường chiếm 5432).
POSTGRES_PORT=5433
ConnectionStrings__PostgresAdmin="Host=localhost;Port=${POSTGRES_PORT};Database=${POSTGRES_DB};Username=${POSTGRES_USER};Password=${POSTGRES_PASSWORD}"
ConnectionStrings__Postgres="Host=localhost;Port=${POSTGRES_PORT};Database=${POSTGRES_DB};Username=${POSTGRES_APP_USER};Password=${POSTGRES_APP_PASSWORD}"
```
Cập nhật `.env` của máy dev tương tự, `POSTGRES_APP_PASSWORD` sinh ngẫu nhiên (`openssl rand -hex 16`).

- [ ] **Step 8: Test support dùng 2 role**

`tests/ProfitBrain.IntegrationTests/Support/ApiFactory.cs`:
- Thêm `using Npgsql;` và `using ProfitBrain.Infrastructure.Persistence;`.
- Thêm:
```csharp
    public const string AppRole = "profitbrain_app";
    public const string AppRolePassword = "app-role-password";

    public string AdminConnectionString => _postgres.GetConnectionString();

    /// <summary>Role ứng dụng (không phải superuser) — API dùng role này nên RLS có hiệu lực như production.</summary>
    public string AppConnectionString => new NpgsqlConnectionStringBuilder(AdminConnectionString)
    {
        Username = AppRole,
        Password = AppRolePassword
    }.ConnectionString;
```
- `ConfigureWebHost`: `builder.UseSetting("ConnectionStrings:Postgres", AppConnectionString);`
- `InitializeAsync`: thay `db.Database.MigrateAsync()` bằng `await DatabaseMigrator.MigrateAsync(AdminConnectionString, AppConnectionString);` và dựng `options` bằng `AdminConnectionString` (seed chạy bằng owner).

`tests/ProfitBrain.IntegrationTests/Support/IdentityFactory.cs` — `ConfigureWebHost`:
```csharp
        var admin = _postgres.GetConnectionString();
        builder.UseSetting("ConnectionStrings:PostgresAdmin", admin);
        builder.UseSetting("ConnectionStrings:Postgres", new NpgsqlConnectionStringBuilder(admin)
        {
            Username = "profitbrain_app",
            Password = "app-role-password"
        }.ConnectionString);
```
(thêm `using Npgsql;`; bỏ dòng `ConnectionStrings:Postgres` cũ).

- [ ] **Step 9: Integration test chứng minh RLS chặn dữ liệu**

`tests/ProfitBrain.IntegrationTests/RowLevelSecurityTests.cs`
```csharp
using Npgsql;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>RLS là lớp phòng thủ thứ hai: kể cả truy vấn SQL thô bằng role ứng dụng cũng không thấy dữ liệu tenant khác.</summary>
public class RowLevelSecurityTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [DockerFact]
    public async Task App_role_only_sees_rows_of_tenant_in_session()
    {
        var datasetId = Guid.NewGuid();
        await using (var admin = new NpgsqlConnection(factory.AdminConnectionString))
        {
            await admin.OpenAsync();
            await using var insert = new NpgsqlCommand("""
                INSERT INTO datasets (id, tenant_id, name, source_type, created_by, created_at, updated_at)
                VALUES (@id, @tenant, 'rls-test', 'Upload', @tenant, now(), now())
                """, admin);
            insert.Parameters.AddWithValue("id", datasetId);
            insert.Parameters.AddWithValue("tenant", ApiFactory.TenantA);
            await insert.ExecuteNonQueryAsync();
        }

        (await CountAsync(tenant: null, datasetId)).Should().Be(0, "chưa đặt tenant thì không thấy gì");
        (await CountAsync(ApiFactory.TenantB, datasetId)).Should().Be(0);
        (await CountAsync(ApiFactory.TenantA, datasetId)).Should().Be(1);
    }

    [DockerFact]
    public async Task App_role_cannot_insert_rows_for_another_tenant()
    {
        await using var connection = await OpenAppConnectionAsync(ApiFactory.TenantB);
        await using var insert = new NpgsqlCommand("""
            INSERT INTO datasets (id, tenant_id, name, source_type, created_by, created_at, updated_at)
            VALUES (gen_random_uuid(), @tenant, 'spoof', 'Upload', @tenant, now(), now())
            """, connection);
        insert.Parameters.AddWithValue("tenant", ApiFactory.TenantA);

        var act = () => insert.ExecuteNonQueryAsync();

        (await act.Should().ThrowAsync<PostgresException>()).Which.SqlState.Should().Be("42501");
    }

    [DockerFact]
    public async Task App_role_is_not_superuser()
    {
        await using var connection = await OpenAppConnectionAsync(null);
        await using var command = new NpgsqlCommand("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user", connection);

        ((bool)(await command.ExecuteScalarAsync())!).Should().BeFalse();
    }

    private async Task<long> CountAsync(Guid? tenant, Guid datasetId)
    {
        await using var connection = await OpenAppConnectionAsync(tenant);
        await using var command = new NpgsqlCommand("SELECT count(*) FROM datasets WHERE id = @id", connection);
        command.Parameters.AddWithValue("id", datasetId);
        return (long)(await command.ExecuteScalarAsync())!;
    }

    private async Task<NpgsqlConnection> OpenAppConnectionAsync(Guid? tenant)
    {
        var connection = new NpgsqlConnection(factory.AppConnectionString);
        await connection.OpenAsync();
        if (tenant is not null)
        {
            await using var set = new NpgsqlCommand("SELECT set_config('app.tenant_id', @t, false)", connection);
            set.Parameters.AddWithValue("t", tenant.Value.ToString());
            await set.ExecuteNonQueryAsync();
        }
        return connection;
    }
}
```
Integration test cần `ProfitBrain.Infrastructure` nội bộ? Không — `DatabaseMigrator` là public. `Npgsql` có sẵn qua tham chiếu Api → Infrastructure.

Run: `dotnet test tests/ProfitBrain.IntegrationTests --filter RowLevelSecurityTests` → PASS (3 test). Nếu `App_role_cannot_insert…` trả mã khác `42501`, đọc message: RLS vi phạm `WITH CHECK` phải là `new row violates row-level security policy` (42501).

- [ ] **Step 10: Chạy toàn bộ và kiểm tra dev thật**

Run: `dotnet build --nologo -v quiet && dotnet test --nologo` → tất cả PASS (Sprint 1 cũ vẫn xanh vì API giờ chạy bằng role app).
Run: `dotnet ef migrations has-pending-model-changes -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure` → "No changes".
Kiểm tra tay: `docker compose up -d postgres redis seq`, chạy Identity (`dotnet run --project src/ProfitBrain.Identity`) → log không lỗi; rồi `docker compose exec postgres psql -U profitbrain -d profitbrain -c "\du"` thấy `profitbrain_app` không có `Superuser`. Chạy Api, gọi `/health/ready` → Healthy.

- [ ] **Step 11: Commit message cho người dùng**

```
feat(backend): dataset domain, tables with row-level security, non-superuser app role

- domain: Dataset, DatasetVersion state machine, FactSale, field catalog, mapping schema
- persistence: datasets/dataset_versions/fact_sales with jsonb columns and tenant query filters
- rls: tenant_isolation policy (ENABLE + FORCE) and interceptor that sets app.tenant_id per connection
- app connects as profitbrain_app (NOSUPERUSER NOBYPASSRLS); migrations run as owner via
  ConnectionStrings:PostgresAdmin, dev seeder provisions the role and grants

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

---

### Task 2: Contracts, MassTransit + Outbox, blob storage

**Files:**
- Modify: `Directory.Packages.props`, `src/ProfitBrain.Infrastructure/ProfitBrain.Infrastructure.csproj`, `tests/ProfitBrain.IntegrationTests/ProfitBrain.IntegrationTests.csproj`
- Create: `src/ProfitBrain.Contracts/ITenantMessage.cs`, `src/ProfitBrain.Contracts/Datasets/DatasetMessages.cs`
- Create: `src/ProfitBrain.Application/Abstractions/IBlobStorage.cs`, `IEventPublisher.cs`
- Create: `src/ProfitBrain.Infrastructure/Storage/*`, `Messaging/*`, `Tenancy/MessageTenantContext.cs`
- Create: migration `AddMessagingOutbox`
- Modify: `AppDbContext.cs`, `src/ProfitBrain.Api/Program.cs`, `appsettings.json`, `appsettings.Development.json` (Api), `.env.example`, `.env`
- Modify: `tests/ProfitBrain.IntegrationTests/Support/ApiFactory.cs`
- Test: `tests/ProfitBrain.UnitTests/Datasets/TenantConsumeFilterTests.cs`, `tests/ProfitBrain.IntegrationTests/InfrastructureTests.cs`, `tests/ProfitBrain.ArchitectureTests/LayerDependencyTests.cs`

**Interfaces:**
- Consumes: `TenantConnectionInterceptor.ApplyAsync` (Task 1).
- Produces: `ITenantMessage { Guid TenantId }`; `DatasetUploaded/DatasetImportRequested/DatasetVersionReady(Guid TenantId, Guid DatasetId, Guid VersionId)`, `DatasetDeleted(Guid TenantId, Guid DatasetId)`; `IEventPublisher.PublishAsync<T>(T, CancellationToken)` (ghi vào outbox, gửi sau `SaveChangesAsync`); `IBlobStorage.UploadAsync(key, stream, contentType, ct)`, `OpenReadAsync(key, ct)`, `DeleteAsync(key, ct)`, `DeletePrefixAsync(prefix, ct)`; `services.AddMessaging(configuration, Action<IBusRegistrationConfigurator>? consumers = null)`; `services.AddBlobStorage(configuration)`; `MessageTenantContext.Set(Guid)`; `ApiFactory.Settings` (dictionary cấu hình dùng chung với Worker ở Task 5).

- [ ] **Step 1: Package**

`Directory.Packages.props` — thêm nhóm:
```xml
  <ItemGroup Label="Messaging and storage">
    <!-- MassTransit 8.x là dòng cuối còn giấy phép Apache 2.0 (v9 là thương mại) -->
    <PackageVersion Include="MassTransit" Version="8.5.10" />
    <PackageVersion Include="MassTransit.RabbitMQ" Version="8.5.10" />
    <PackageVersion Include="MassTransit.EntityFrameworkCore" Version="8.5.10" />
    <PackageVersion Include="AWSSDK.S3" Version="4.0.103.4" />
    <PackageVersion Include="CsvHelper" Version="33.1.0" />
    <PackageVersion Include="ExcelDataReader" Version="3.9.0" />
  </ItemGroup>
```
và trong nhóm Tests: `Testcontainers.RabbitMq` 4.15.0, `Testcontainers.Minio` 4.15.0, `ClosedXML` 0.105.1.

`ProfitBrain.Infrastructure.csproj` thêm `MassTransit.RabbitMQ`, `MassTransit.EntityFrameworkCore`, `AWSSDK.S3`, `CsvHelper`, `ExcelDataReader`. `ProfitBrain.IntegrationTests.csproj` thêm `Testcontainers.RabbitMq`, `Testcontainers.Minio`, `ClosedXML`. `ProfitBrain.UnitTests.csproj` thêm `ClosedXML`.

Run: `dotnet restore && dotnet list package --vulnerable --include-transitive` → không có lỗ hổng. Nếu có, pin bản vá trong `Directory.Packages.props` như đã làm với `Microsoft.Extensions.Configuration`.

- [ ] **Step 2: Contracts và abstraction**

`src/ProfitBrain.Contracts/ITenantMessage.cs`
```csharp
namespace ProfitBrain.Contracts;

/// <summary>Mọi message xử lý dữ liệu của tenant phải mang TenantId để Worker áp filter + RLS đúng tenant.</summary>
public interface ITenantMessage
{
    Guid TenantId { get; }
}
```

`src/ProfitBrain.Contracts/Datasets/DatasetMessages.cs`
```csharp
namespace ProfitBrain.Contracts.Datasets;

/// <summary>File đã lên blob, version ở trạng thái Pending → Worker phân tích header.</summary>
public sealed record DatasetUploaded(Guid TenantId, Guid DatasetId, Guid VersionId) : ITenantMessage;

/// <summary>Mapping đã chốt, version ở trạng thái Importing → Worker import.</summary>
public sealed record DatasetImportRequested(Guid TenantId, Guid DatasetId, Guid VersionId) : ITenantMessage;

/// <summary>Version mới đã thành version hiện hành (Sprint 3: tính lại KPI, xóa cache).</summary>
public sealed record DatasetVersionReady(Guid TenantId, Guid DatasetId, Guid VersionId) : ITenantMessage;

/// <summary>Dataset bị xóa mềm → Worker xóa fact_sales và blob.</summary>
public sealed record DatasetDeleted(Guid TenantId, Guid DatasetId) : ITenantMessage;
```

`src/ProfitBrain.Application/Abstractions/IEventPublisher.cs`
```csharp
namespace ProfitBrain.Application.Abstractions;

/// <summary>
/// Publish integration event qua transactional outbox: message được ghi cùng <c>SaveChangesAsync</c> của
/// <see cref="IApplicationDbContext"/> và chỉ được gửi đi khi transaction đó commit.
/// </summary>
public interface IEventPublisher
{
    Task PublishAsync<T>(T message, CancellationToken cancellationToken = default) where T : class;
}
```

`src/ProfitBrain.Application/Abstractions/IBlobStorage.cs`
```csharp
namespace ProfitBrain.Application.Abstractions;

/// <summary>Lưu file (MinIO/S3). Key do server sinh, không bao giờ lấy từ tên file người dùng gửi.</summary>
public interface IBlobStorage
{
    Task UploadAsync(string key, Stream content, string contentType, CancellationToken cancellationToken = default);

    /// <summary>Stream đọc nội dung; caller phải dispose.</summary>
    Task<Stream> OpenReadAsync(string key, CancellationToken cancellationToken = default);

    Task DeleteAsync(string key, CancellationToken cancellationToken = default);

    Task DeletePrefixAsync(string prefix, CancellationToken cancellationToken = default);
}
```

- [ ] **Step 3: Test cho filter tenant của consumer (fail)**

`tests/ProfitBrain.UnitTests/Datasets/TenantConsumeFilterTests.cs`
```csharp
using MassTransit;
using NSubstitute;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Infrastructure.Messaging;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.UnitTests.Datasets;

public class TenantConsumeFilterTests
{
    [Fact]
    public void Tenant_is_read_from_message_and_from_faults()
    {
        var tenant = Guid.NewGuid();
        var uploaded = new DatasetUploaded(tenant, Guid.NewGuid(), Guid.NewGuid());
        var fault = Substitute.For<Fault<DatasetUploaded>>();
        fault.Message.Returns(uploaded);

        TenantConsumeFilter<DatasetUploaded>.TenantOf(uploaded).Should().Be(tenant);
        TenantConsumeFilter<Fault<DatasetUploaded>>.TenantOf(fault).Should().Be(tenant);
        TenantConsumeFilter<object>.TenantOf(new object()).Should().BeNull();
    }

    [Fact]
    public void Message_tenant_context_cannot_switch_tenant_within_a_scope()
    {
        var context = new MessageTenantContext();
        var tenant = Guid.NewGuid();
        context.Set(tenant);
        context.Set(tenant);

        var act = () => context.Set(Guid.NewGuid());

        act.Should().Throw<InvalidOperationException>();
        context.TenantId.Should().Be(tenant);
    }
}
```
Run: `dotnet test tests/ProfitBrain.UnitTests --filter TenantConsumeFilterTests` → FAIL (build error).

- [ ] **Step 4: Tenant context cho message, filter, publisher, cấu hình MassTransit**

`src/ProfitBrain.Infrastructure/Tenancy/MessageTenantContext.cs`
```csharp
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Tenancy;

/// <summary>Tenant của message đang xử lý trong Worker (scoped theo message). Filter luôn bật.</summary>
public sealed class MessageTenantContext : ITenantContext
{
    public Guid? TenantId { get; private set; }

    public bool IsFilterEnabled => true;

    public void Set(Guid tenantId)
    {
        if (TenantId is { } current && current != tenantId)
            throw new InvalidOperationException("Không được đổi tenant trong cùng một scope xử lý message.");
        TenantId = tenantId;
    }
}
```

`src/ProfitBrain.Infrastructure/Messaging/TenantConsumeFilter.cs`
```csharp
using System.Data;
using MassTransit;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Contracts;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.Infrastructure.Messaging;

/// <summary>
/// Đặt tenant của message vào scope trước khi consumer chạy, để Global Query Filter và RLS áp đúng tenant.
/// Outbox của MassTransit có thể đã mở connection trước filter này, nên phải đặt lại <c>app.tenant_id</c> ngay.
/// Message không có tenant bị từ chối (fail closed).
/// </summary>
internal sealed class TenantConsumeFilter<T>(
    MessageTenantContext tenant, AppDbContext db, TenantConnectionInterceptor interceptor)
    : IFilter<ConsumeContext<T>> where T : class
{
    public async Task Send(ConsumeContext<T> context, IPipe<ConsumeContext<T>> next)
    {
        var tenantId = TenantOf(context.Message)
            ?? throw new InvalidOperationException($"Message {typeof(T).Name} không có TenantId.");
        tenant.Set(tenantId);

        var connection = db.Database.GetDbConnection();
        if (connection.State == ConnectionState.Open)
            await interceptor.ApplyAsync(connection, context.CancellationToken);

        await next.Send(context);
    }

    public void Probe(ProbeContext context) => context.CreateFilterScope("tenant");

    internal static Guid? TenantOf(object message) => message switch
    {
        ITenantMessage m => m.TenantId,
        Fault<DatasetUploaded> f => f.Message.TenantId,
        Fault<DatasetImportRequested> f => f.Message.TenantId,
        _ => null
    };
}
```

`src/ProfitBrain.Infrastructure/Messaging/MassTransitEventPublisher.cs`
```csharp
using MassTransit;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Messaging;

/// <summary>Với bus outbox, <see cref="IPublishEndpoint"/> ghi message vào AppDbContext thay vì gửi thẳng.</summary>
internal sealed class MassTransitEventPublisher(IPublishEndpoint publishEndpoint) : IEventPublisher
{
    public Task PublishAsync<T>(T message, CancellationToken cancellationToken = default) where T : class =>
        publishEndpoint.Publish(message, cancellationToken);
}
```

`src/ProfitBrain.Infrastructure/Messaging/MessagingOptions.cs`
```csharp
namespace ProfitBrain.Infrastructure.Messaging;

public sealed class RabbitMqOptions
{
    public const string SectionName = "RabbitMq";

    public string Host { get; set; } = "localhost";
    public ushort Port { get; set; } = 5672;
    public string VirtualHost { get; set; } = "/";
    public string Username { get; set; } = "guest";
    public string Password { get; set; } = "guest";
}

public sealed class MessagingOptions
{
    public const string SectionName = "Messaging";

    /// <summary>Khoảng chờ giữa các lần retry lỗi hạ tầng (ms). Null → 1s, 5s, 15s. Test đặt ngắn hơn.</summary>
    public int[]? RetryIntervalsMs { get; set; }
}
```

`src/ProfitBrain.Infrastructure/Messaging/MessagingSetup.cs`
```csharp
using MassTransit;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Messaging;

public static class MessagingSetup
{
    private static readonly int[] DefaultRetryIntervalsMs = [1_000, 5_000, 15_000];

    /// <summary>
    /// MassTransit + RabbitMQ + EF Outbox (mục 6.4 của spec). Api chỉ publish; Worker truyền thêm consumer.
    /// Mỗi consumer chạy trong transaction của outbox/inbox: retry → outbox → gắn tenant → consumer.
    /// </summary>
    public static IServiceCollection AddMessaging(this IServiceCollection services, IConfiguration configuration,
        Action<IBusRegistrationConfigurator>? configureConsumers = null)
    {
        var rabbit = configuration.GetSection(RabbitMqOptions.SectionName).Get<RabbitMqOptions>() ?? new RabbitMqOptions();
        var retry = (configuration.GetSection(MessagingOptions.SectionName).Get<MessagingOptions>()?.RetryIntervalsMs
                     ?? DefaultRetryIntervalsMs).Select(ms => TimeSpan.FromMilliseconds(ms)).ToArray();

        services.AddMassTransit(x =>
        {
            x.SetKebabCaseEndpointNameFormatter();
            x.ConfigureHealthCheckOptions(o =>
            {
                o.Name = "rabbitmq";
                o.Tags.Add("ready");
            });

            x.AddEntityFrameworkOutbox<AppDbContext>(o =>
            {
                o.UsePostgres();
                o.UseBusOutbox();
            });

            x.AddConfigureEndpointsCallback((context, _, endpoint) =>
            {
                endpoint.UseMessageRetry(r => r.Intervals(retry));
                endpoint.UseEntityFrameworkOutbox<AppDbContext>(context);
                endpoint.UseConsumeFilter(typeof(TenantConsumeFilter<>), context);
            });

            configureConsumers?.Invoke(x);

            x.UsingRabbitMq((context, cfg) =>
            {
                cfg.Host(rabbit.Host, rabbit.Port, rabbit.VirtualHost, h =>
                {
                    h.Username(rabbit.Username);
                    h.Password(rabbit.Password);
                });
                cfg.ConfigureEndpoints(context);
            });
        });

        services.AddScoped<IEventPublisher, MassTransitEventPublisher>();
        return services;
    }
}
```

`AppDbContext.OnModelCreating` — thêm `using MassTransit;` và sau `ApplyConfigurationsFromAssembly`:
```csharp
        // Bảng inbox/outbox của MassTransit (tên snake_case theo naming convention).
        builder.AddInboxStateEntity();
        builder.AddOutboxMessageEntity();
        builder.AddOutboxStateEntity();
```

Run: `dotnet test tests/ProfitBrain.UnitTests --filter TenantConsumeFilterTests` → PASS.

- [ ] **Step 5: Migration outbox**

Run: `dotnet ef migrations add AddMessagingOutbox -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure -o Persistence/Migrations`
Kiểm tra migration tạo `inbox_state`, `outbox_message`, `outbox_state` (snake_case). Nếu tên bảng khác snake_case (MassTransit tự đặt tên), thêm `builder.Entity<InboxState>().ToTable("inbox_state")` v.v. rồi tạo lại migration.

- [ ] **Step 6: Blob storage**

`src/ProfitBrain.Infrastructure/Storage/StorageOptions.cs`
```csharp
namespace ProfitBrain.Infrastructure.Storage;

public sealed class StorageOptions
{
    public const string SectionName = "Storage";

    /// <summary>Endpoint S3-compatible (MinIO: http://localhost:9000). Để trống → AWS S3 theo <see cref="Region"/>.</summary>
    public string ServiceUrl { get; set; } = string.Empty;
    public string Region { get; set; } = "us-east-1";
    public string Bucket { get; set; } = "profitbrain-datasets";
    public string AccessKey { get; set; } = string.Empty;
    public string SecretKey { get; set; } = string.Empty;
    public bool ForcePathStyle { get; set; } = true;

    /// <summary>Tự tạo bucket khi khởi động (Development/test).</summary>
    public bool EnsureBucket { get; set; }
}
```

`src/ProfitBrain.Infrastructure/Storage/S3BlobStorage.cs`
```csharp
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Options;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Storage;

internal sealed class S3BlobStorage(IAmazonS3 s3, IOptions<StorageOptions> options) : IBlobStorage
{
    private string Bucket => options.Value.Bucket;

    public Task UploadAsync(string key, Stream content, string contentType, CancellationToken cancellationToken = default) =>
        s3.PutObjectAsync(new PutObjectRequest
        {
            BucketName = Bucket,
            Key = key,
            InputStream = content,
            ContentType = contentType,
            AutoCloseStream = false
        }, cancellationToken);

    public async Task<Stream> OpenReadAsync(string key, CancellationToken cancellationToken = default)
    {
        var response = await s3.GetObjectAsync(Bucket, key, cancellationToken);
        return response.ResponseStream;
    }

    public Task DeleteAsync(string key, CancellationToken cancellationToken = default) =>
        s3.DeleteObjectAsync(Bucket, key, cancellationToken);

    public async Task DeletePrefixAsync(string prefix, CancellationToken cancellationToken = default)
    {
        var request = new ListObjectsV2Request { BucketName = Bucket, Prefix = prefix };
        ListObjectsV2Response page;
        do
        {
            page = await s3.ListObjectsV2Async(request, cancellationToken);
            var objects = page.S3Objects ?? [];
            if (objects.Count > 0)
            {
                await s3.DeleteObjectsAsync(new DeleteObjectsRequest
                {
                    BucketName = Bucket,
                    Objects = objects.Select(o => new KeyVersion { Key = o.Key }).ToList()
                }, cancellationToken);
            }
            request.ContinuationToken = page.NextContinuationToken;
        } while (page.IsTruncated == true);
    }
}
```

`src/ProfitBrain.Infrastructure/Storage/S3HealthCheck.cs`
```csharp
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Options;

namespace ProfitBrain.Infrastructure.Storage;

internal sealed class S3HealthCheck(IAmazonS3 s3, IOptions<StorageOptions> options) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        try
        {
            await s3.ListObjectsV2Async(new ListObjectsV2Request { BucketName = options.Value.Bucket, MaxKeys = 1 },
                cancellationToken);
            return HealthCheckResult.Healthy();
        }
        catch (Exception e) when (e is AmazonS3Exception or HttpRequestException)
        {
            return new HealthCheckResult(context.Registration.FailureStatus, "Không truy cập được blob storage", e);
        }
    }
}
```

`src/ProfitBrain.Infrastructure/Storage/BucketInitializer.cs`
```csharp
using Amazon.S3;
using Amazon.S3.Util;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace ProfitBrain.Infrastructure.Storage;

/// <summary>Dev/test: tạo bucket nếu chưa có. Production tạo bucket bằng hạ tầng (IaC).</summary>
internal sealed class BucketInitializer(IAmazonS3 s3, IOptions<StorageOptions> options) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (!await AmazonS3Util.DoesS3BucketExistV2Async(s3, options.Value.Bucket))
            await s3.PutBucketAsync(options.Value.Bucket, cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
```

`src/ProfitBrain.Infrastructure/Storage/StorageSetup.cs`
```csharp
using Amazon;
using Amazon.Runtime;
using Amazon.S3;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Storage;

public static class StorageSetup
{
    public static IServiceCollection AddBlobStorage(this IServiceCollection services, IConfiguration configuration)
    {
        var section = configuration.GetSection(StorageOptions.SectionName);
        services.Configure<StorageOptions>(section);

        services.AddSingleton<IAmazonS3>(sp =>
        {
            var o = sp.GetRequiredService<IOptions<StorageOptions>>().Value;
            var config = new AmazonS3Config
            {
                ForcePathStyle = o.ForcePathStyle,
                // MinIO chưa hỗ trợ đủ checksum mặc định mới của AWS SDK v4 → chỉ tính khi bắt buộc.
                RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
                ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED
            };
            if (string.IsNullOrWhiteSpace(o.ServiceUrl))
            {
                config.RegionEndpoint = RegionEndpoint.GetBySystemName(o.Region);
            }
            else
            {
                config.ServiceURL = o.ServiceUrl;
                config.AuthenticationRegion = o.Region;
            }
            return new AmazonS3Client(new BasicAWSCredentials(o.AccessKey, o.SecretKey), config);
        });
        services.AddSingleton<IBlobStorage, S3BlobStorage>();

        if (section.GetValue<bool>(nameof(StorageOptions.EnsureBucket)))
            services.AddHostedService<BucketInitializer>();

        services.AddHealthChecks().AddCheck<S3HealthCheck>("storage", tags: ["ready"]);
        return services;
    }
}
```

- [ ] **Step 7: Nối vào Api + cấu hình**

`src/ProfitBrain.Api/Program.cs` — thêm `using ProfitBrain.Infrastructure.Messaging;`, `using ProfitBrain.Infrastructure.Storage;` và:
```csharp
builder.Services
    .AddApplication()
    .AddInfrastructure(builder.Configuration)
    .AddBlobStorage(builder.Configuration)
    .AddMessaging(builder.Configuration)
    .AddIdentityStores();
```
`src/ProfitBrain.Api/appsettings.json` thêm:
```json
  "RabbitMq": { "Host": "", "Port": 5672, "VirtualHost": "/" },
  "Storage": { "ServiceUrl": "", "Bucket": "profitbrain-datasets", "EnsureBucket": false },
```
`src/ProfitBrain.Api/appsettings.Development.json` thêm:
```json
  "RabbitMq": { "Host": "localhost" },
  "Storage": { "ServiceUrl": "http://localhost:9000", "EnsureBucket": true },
```
`.env.example` (và `.env`): thêm dưới khối RabbitMQ / MinIO:
```
RabbitMq__Username=${RABBITMQ_USER}
RabbitMq__Password=${RABBITMQ_PASSWORD}
```
```
# Dev dùng tài khoản root của MinIO; production dùng access key riêng chỉ có quyền trên bucket.
Storage__AccessKey=${MINIO_ROOT_USER}
Storage__SecretKey=${MINIO_ROOT_PASSWORD}
```

- [ ] **Step 8: ApiFactory có RabbitMQ + MinIO**

`tests/ProfitBrain.IntegrationTests/Support/ApiFactory.cs`:
```csharp
using Testcontainers.Minio;
using Testcontainers.RabbitMq;
...
    private readonly RabbitMqContainer _rabbit = new RabbitMqBuilder("rabbitmq:4-alpine").Build();
    private readonly MinioContainer _minio = new MinioBuilder("minio/minio:latest").Build();

    /// <summary>Cấu hình dùng chung cho API và Worker host của test.</summary>
    public IReadOnlyDictionary<string, string?> Settings => new Dictionary<string, string?>
    {
        ["ConnectionStrings:Postgres"] = AppConnectionString,
        ["ConnectionStrings:Redis"] = "",
        ["RabbitMq:Host"] = _rabbit.Hostname,
        ["RabbitMq:Port"] = _rabbit.GetMappedPublicPort(5672).ToString(),
        ["RabbitMq:Username"] = "rabbitmq",
        ["RabbitMq:Password"] = "rabbitmq",
        ["Messaging:RetryIntervalsMs:0"] = "100",
        ["Messaging:RetryIntervalsMs:1"] = "100",
        ["Storage:ServiceUrl"] = _minio.GetConnectionString(),
        ["Storage:AccessKey"] = _minio.GetAccessKey(),
        ["Storage:SecretKey"] = _minio.GetSecretKey(),
        ["Storage:Bucket"] = "profitbrain-test",
        ["Storage:EnsureBucket"] = "true"
    };
```
Trong `ConfigureWebHost`, thay các `UseSetting` connection string bằng `foreach (var (key, value) in Settings) builder.UseSetting(key, value);` (giữ `Auth:Issuer`, `Invitations:RegisterUrl`). Trong `InitializeAsync`: `await Task.WhenAll(_postgres.StartAsync(), _rabbit.StartAsync(), _minio.StartAsync());`. Trong `DisposeAsync`: dispose cả `_rabbit`, `_minio`.
(Nếu constructor có tham số image không có ở 4.15.0, dùng `new RabbitMqBuilder().WithImage("rabbitmq:4-alpine")`; username/password mặc định của module là `rabbitmq`/`rabbitmq` — kiểm tra `RabbitMqBuilder.DefaultUsername`.)

- [ ] **Step 9: Integration test hạ tầng**

`tests/ProfitBrain.IntegrationTests/InfrastructureTests.cs`
```csharp
using System.Net;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class InfrastructureTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [DockerFact]
    public async Task Readiness_includes_postgres_rabbitmq_and_storage()
    {
        var client = factory.CreateClient();

        // Bus MassTransit khởi động bất đồng bộ → chờ tối đa 30 giây.
        HttpResponseMessage response = null!;
        for (var i = 0; i < 60; i++)
        {
            response = await client.GetAsync("/health/ready");
            if (response.StatusCode == HttpStatusCode.OK) break;
            await Task.Delay(500);
        }

        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    [DockerFact]
    public async Task Blob_storage_round_trip_and_prefix_delete()
    {
        var blobs = factory.Services.GetRequiredService<IBlobStorage>();
        var prefix = $"tests/{Guid.NewGuid()}/";
        await blobs.UploadAsync(prefix + "a.csv", new MemoryStream("xin chào"u8.ToArray()), "text/csv");
        await blobs.UploadAsync(prefix + "b.csv", new MemoryStream("b"u8.ToArray()), "text/csv");

        await using (var stream = await blobs.OpenReadAsync(prefix + "a.csv"))
            (await new StreamReader(stream, Encoding.UTF8).ReadToEndAsync()).Should().Be("xin chào");

        await blobs.DeletePrefixAsync(prefix);

        var act = () => blobs.OpenReadAsync(prefix + "b.csv");
        await act.Should().ThrowAsync<Amazon.S3.AmazonS3Exception>();
    }
}
```

- [ ] **Step 10: Architecture test**

`tests/ProfitBrain.ArchitectureTests/LayerDependencyTests.cs` — thêm `"MassTransit", "Amazon"` vào danh sách cấm của `Application_does_not_depend_on_outer_layers`, và:
```csharp
    [Fact]
    public void Contracts_depend_only_on_the_base_library()
    {
        var result = Types.InAssembly(typeof(ProfitBrain.Contracts.ITenantMessage).Assembly).ShouldNot().HaveDependencyOnAny(
                "ProfitBrain.Domain", "ProfitBrain.Application", "ProfitBrain.Infrastructure", "MassTransit",
                "Microsoft.EntityFrameworkCore")
            .GetResult();

        result.IsSuccessful.Should().BeTrue(Describe(result));
    }
```

- [ ] **Step 11: Chạy toàn bộ**

Run: `dotnet build --nologo -v quiet && dotnet test --nologo` → PASS. `has-pending-model-changes` → không thay đổi. Kiểm tra tay: `docker compose up -d postgres redis rabbitmq minio seq`, chạy Identity rồi Api, `curl -k https://localhost:5002/health/ready` → `Healthy`; MinIO console http://localhost:9001 có bucket `profitbrain-datasets`.

- [ ] **Step 12: Commit message**

```
feat(backend): messaging with MassTransit outbox and S3-compatible blob storage

- contracts: dataset messages carrying TenantId
- infrastructure: MassTransit 8 + RabbitMQ, EF bus/consumer outbox and inbox (migration),
  retry policy, tenant consume filter that re-applies app.tenant_id for RLS
- storage: IBlobStorage over AWSSDK.S3 (MinIO in dev), bucket bootstrap, health check
- api: readiness now covers RabbitMQ and storage; tests run RabbitMQ and MinIO containers

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

---

### Task 3: Parsing lõi (thuần, unit test)

**Files:**
- Create: `src/ProfitBrain.Application/Datasets/DatasetLimits.cs`, `DatasetBlobKeys.cs`
- Create: `src/ProfitBrain.Application/Datasets/Parsing/{TextNormalizer,MappingSuggester,DateValueParser,NumberValueParser,CellText,ImportErrorCollector,RowMapper,FileSignature,SchemaRules,HeaderRules,DatasetAnalysis,ITabularFileReader,InvalidDatasetFileException}.cs`
- Create: `src/ProfitBrain.Infrastructure/Datasets/Files/{CsvTabularFileReader,XlsxTabularFileReader,XlsxSafety,TabularFileReaderFactory,TempFile}.cs`
- Test: `tests/ProfitBrain.UnitTests/Datasets/{TextNormalizerTests,MappingSuggesterTests,DateValueParserTests,NumberValueParserTests,RowMapperTests,FileSignatureTests,SchemaRulesTests,TabularReaderTests}.cs`

**Interfaces:**
- Produces:
  - `DatasetLimits` const: `MaxFileBytes`, `MaxRows`, `MaxColumns`, `MaxCellLength`, `MaxStoredErrors`, `SampleRows`, `KeepReadyVersions`, `MaxUncompressedXlsxBytes`.
  - `DatasetBlobKeys.Version(Guid tenantId, Guid datasetId, Guid versionId, DatasetFileFormat)`, `DatasetBlobKeys.DatasetPrefix(Guid tenantId, Guid datasetId)`, `DatasetBlobKeys.ContentType(DatasetFileFormat)`.
  - `TextNormalizer.Normalize(string?) → string`
  - `MappingSuggester.Suggest(IReadOnlyList<string> headers) → IReadOnlyDictionary<string,string>` (field → header)
  - `DateValueParser.TryParse(object?, CultureInfo, string? format, out DateOnly)`, `DetectFormat(IEnumerable<object?>, CultureInfo) → string?`
  - `NumberValueParser.TryParse(object?, CultureInfo, out decimal)`
  - `CellText.Format(object?) → string?`
  - `ImportErrorCollector(int maxStored)`: `Add(RowError)`, `Total`, `HasErrors`, `ToReport()`
  - `FactRow(...)`, `RowMapper(IReadOnlyList<string> headers, DatasetSchema schema)`: `Map(IReadOnlyList<object?> cells, int rowNumber, ImportErrorCollector errors) → FactRow?`, `static IsBlank(IReadOnlyList<object?>)`
  - `FileSignature.Detect(string fileName, ReadOnlySpan<byte> head) → DatasetFileFormat?`
  - `SchemaRules.Normalize(DatasetSchema) → DatasetSchema`, `SchemaRules.Validate(DatasetSchema, IReadOnlyList<string>? headers) → IReadOnlyList<SchemaError>` với `SchemaError(string Property, string Message)`
  - `HeaderRules.EnsureValid(IReadOnlyList<string>)` (ném `InvalidDatasetFileException`), `HeaderRules.TrimTrailingBlank(IEnumerable<string?>) → IReadOnlyList<string>`
  - `DatasetAnalysis.Build(IReadOnlyList<string> headers, IReadOnlyList<IReadOnlyList<object?>> samples, string culture) → DetectedColumns`
  - `ITabularFileReader : IDisposable { Headers; bool Read(); Current; RowNumber }`, `ITabularFileReaderFactory.Open(string path, DatasetFileFormat)`
  - `InvalidDatasetFileException(string message)`
  - Infrastructure: `TabularFileReaderFactory`, `TempFile.DownloadAsync(IBlobStorage, string key, CancellationToken) → TempFile` (`Path`, `DisposeAsync` xóa file).

- [ ] **Step 1: Hằng số, key blob, exception**

`src/ProfitBrain.Application/Datasets/DatasetLimits.cs`
```csharp
namespace ProfitBrain.Application.Datasets;

public static class DatasetLimits
{
    public const long MaxFileBytes = 50L * 1024 * 1024;
    public const int MaxRows = 1_000_000;
    public const int MaxColumns = 200;
    public const int MaxCellLength = 500;
    public const int MaxStoredErrors = 1000;
    public const int SampleRows = 20;
    public const int KeepReadyVersions = 3;
    public const long MaxUncompressedXlsxBytes = 500L * 1024 * 1024;
}
```

`src/ProfitBrain.Application/Datasets/DatasetBlobKeys.cs`
```csharp
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets;

/// <summary>Key blob do server sinh (không dùng tên file người dùng → không có path traversal).</summary>
public static class DatasetBlobKeys
{
    public static string DatasetPrefix(Guid tenantId, Guid datasetId) => $"tenants/{tenantId}/datasets/{datasetId}/";

    public static string Version(Guid tenantId, Guid datasetId, Guid versionId, DatasetFileFormat format) =>
        $"{DatasetPrefix(tenantId, datasetId)}{versionId}.{(format == DatasetFileFormat.Csv ? "csv" : "xlsx")}";

    public static string ContentType(DatasetFileFormat format) => format == DatasetFileFormat.Csv
        ? "text/csv"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
}
```

`src/ProfitBrain.Application/Datasets/Parsing/InvalidDatasetFileException.cs`
```csharp
namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>File không đọc được hoặc sai cấu trúc; message hiển thị cho người dùng.</summary>
public sealed class InvalidDatasetFileException(string message) : Exception(message);
```

- [ ] **Step 2: Test chuẩn hóa tên cột và gợi ý mapping (fail)**

`tests/ProfitBrain.UnitTests/Datasets/TextNormalizerTests.cs`
```csharp
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.UnitTests.Datasets;

public class TextNormalizerTests
{
    [Theory]
    [InlineData("Doanh thu", "doanhthu")]
    [InlineData("  ĐƠN GIÁ (VNĐ) ", "dongiavnd")]
    [InlineData("Mã SP", "masp")]
    [InlineData("Ngày_giao-dịch", "ngaygiaodich")]
    [InlineData("", "")]
    [InlineData(null, "")]
    public void Removes_diacritics_case_and_symbols(string? input, string expected) =>
        TextNormalizer.Normalize(input).Should().Be(expected);
}
```

`tests/ProfitBrain.UnitTests/Datasets/MappingSuggesterTests.cs`
```csharp
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.UnitTests.Datasets;

public class MappingSuggesterTests
{
    [Fact]
    public void Suggests_vietnamese_headers()
    {
        var mapping = MappingSuggester.Suggest(
            ["Ngày", "Mã SP", "Tên sản phẩm", "Khu vực", "Số lượng", "Doanh thu", "Giá vốn", "Ghi chú"]);

        mapping.Should().BeEquivalentTo(new Dictionary<string, string>
        {
            ["txn_date"] = "Ngày",
            ["product_code"] = "Mã SP",
            ["product_name"] = "Tên sản phẩm",
            ["region"] = "Khu vực",
            ["quantity"] = "Số lượng",
            ["revenue"] = "Doanh thu",
            ["cost"] = "Giá vốn"
        });
    }

    [Fact]
    public void Suggests_english_headers_and_partial_matches()
    {
        var mapping = MappingSuggester.Suggest(["Order Date", "SKU", "Sales Amount (VND)", "Sales Channel"]);

        mapping["txn_date"].Should().Be("Order Date");
        mapping["product_code"].Should().Be("SKU");
        mapping["revenue"].Should().Be("Sales Amount (VND)");
        mapping["channel"].Should().Be("Sales Channel");
    }

    [Fact]
    public void Does_not_guess_unrelated_columns_or_reuse_a_column()
    {
        var mapping = MappingSuggester.Suggest(["Ghi chú", "Người tạo", "Doanh thu"]);

        mapping.Should().ContainSingle().Which.Should().Be(new KeyValuePair<string, string>("revenue", "Doanh thu"));
    }
}
```
Run: `dotnet test tests/ProfitBrain.UnitTests --filter "TextNormalizerTests|MappingSuggesterTests"` → FAIL (build error).

- [ ] **Step 3: `TextNormalizer`, `MappingSuggester`**

`src/ProfitBrain.Application/Datasets/Parsing/TextNormalizer.cs`
```csharp
using System.Globalization;
using System.Text;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>Chuẩn hóa tên cột để so khớp: bỏ dấu tiếng Việt, chữ thường, chỉ giữ chữ cái/chữ số ASCII.</summary>
public static class TextNormalizer
{
    public static string Normalize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
            return string.Empty;

        var decomposed = text.Trim().ToLowerInvariant().Replace('đ', 'd').Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(decomposed.Length);
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark && char.IsAsciiLetterOrDigit(c))
                builder.Append(c);
        }
        return builder.ToString();
    }
}
```

`src/ProfitBrain.Application/Datasets/Parsing/MappingSuggester.cs`
```csharp
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>
/// Gợi ý mapping theo tên cột (đã chuẩn hóa) và bộ từ đồng nghĩa Việt/Anh.
/// Khớp chính xác trước, sau đó khớp "chứa" với từ ≥ 4 ký tự. Không đoán được thì bỏ trống.
/// </summary>
public static class MappingSuggester
{
    private static readonly (string Field, string[] Synonyms)[] Synonyms =
    [
        (DatasetFields.TxnDate, ["ngay", "ngaygiaodich", "ngayban", "ngaychungtu", "ngayhoadon", "date", "txndate",
            "transactiondate", "orderdate", "saledate"]),
        (DatasetFields.Revenue, ["doanhthu", "doanhso", "thanhtien", "tongtien", "revenue", "sales", "salesamount",
            "amount", "totalamount"]),
        (DatasetFields.ProductCode, ["masanpham", "masp", "mahang", "mavattu", "sku", "productcode", "productid", "itemcode"]),
        (DatasetFields.ProductName, ["tensanpham", "tensp", "tenhang", "sanpham", "product", "productname", "itemname"]),
        (DatasetFields.Category, ["danhmuc", "nhomhang", "loaihang", "nganhhang", "category", "productcategory"]),
        (DatasetFields.Region, ["khuvuc", "vung", "tinhthanh", "chinhanh", "region", "area", "province", "city"]),
        (DatasetFields.Channel, ["kenh", "kenhban", "kenhbanhang", "channel", "saleschannel"]),
        (DatasetFields.CustomerSegment, ["phankhuc", "phankhuckhachhang", "nhomkhachhang", "loaikhachhang", "segment",
            "customersegment"]),
        (DatasetFields.Quantity, ["soluong", "sl", "quantity", "qty", "units"]),
        (DatasetFields.Cost, ["giavon", "chiphi", "cost", "cogs", "costofgoods"]),
        (DatasetFields.Discount, ["chietkhau", "giamgia", "khuyenmai", "discount"])
    ];

    private const int MinContainsLength = 4;

    public static IReadOnlyDictionary<string, string> Suggest(IReadOnlyList<string> headers)
    {
        var candidates = headers
            .Select(h => (Header: h, Key: TextNormalizer.Normalize(h)))
            .Where(h => h.Key.Length > 0)
            .ToList();
        var result = new Dictionary<string, string>();
        var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        void Pick(Func<string, string[], bool> matches)
        {
            foreach (var (field, synonyms) in Synonyms)
            {
                if (result.ContainsKey(field))
                    continue;
                var match = candidates.FirstOrDefault(c => !used.Contains(c.Header) && matches(c.Key, synonyms));
                if (match.Header is null)
                    continue;
                result[field] = match.Header;
                used.Add(match.Header);
            }
        }

        Pick((key, synonyms) => synonyms.Contains(key));
        Pick((key, synonyms) => synonyms.Any(s => s.Length >= MinContainsLength && key.Contains(s)));
        return result;
    }
}
```
Run lại → PASS. Nếu `Suggests_english_headers_and_partial_matches` fail vì "Sales Channel" bị nhận thành revenue (`sales` ⊂ `saleschannel`): pass "chứa" đi theo thứ tự trường, `revenue` đứng trước `channel`. Sửa bằng cách ở pass 2 ưu tiên synonym dài nhất: với mỗi header, tính synonym dài nhất khớp cho mỗi field và chọn cặp (field, header) có synonym dài nhất trước. Cài đặt thay thế cho pass 2:
```csharp
        var partial = (from c in candidates
                       from s in Synonyms
                       let best = s.Synonyms.Where(x => x.Length >= MinContainsLength && c.Key.Contains(x))
                           .Select(x => x.Length).DefaultIfEmpty(0).Max()
                       where best > 0
                       orderby best descending
                       select (s.Field, c.Header)).ToList();
        foreach (var (field, header) in partial)
        {
            if (result.ContainsKey(field) || used.Contains(header)) continue;
            result[field] = header;
            used.Add(header);
        }
```
(dùng khối này thay cho `Pick(... Contains ...)`; giữ pass exact như trên).

- [ ] **Step 4: Test parse ngày/số (fail)**

`tests/ProfitBrain.UnitTests/Datasets/DateValueParserTests.cs`
```csharp
using System.Globalization;
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.UnitTests.Datasets;

public class DateValueParserTests
{
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    private static readonly CultureInfo Us = CultureInfo.GetCultureInfo("en-US");

    [Theory]
    [InlineData("2026-03-05")]
    [InlineData("2026/03/05")]
    [InlineData("2026.3.5")]
    [InlineData("05/03/2026")]
    [InlineData("5/3/2026")]
    [InlineData("05-03-2026")]
    [InlineData("05.03.2026 14:30")]
    [InlineData("2026-03-05T14:30:00")]
    public void Flexible_formats_in_vietnamese_culture(string text)
    {
        DateValueParser.TryParse(text, Vi, null, out var date).Should().BeTrue();
        date.Should().Be(new DateOnly(2026, 3, 5));
    }

    [Fact]
    public void Ambiguous_day_month_follows_culture()
    {
        DateValueParser.TryParse("03/05/2026", Us, null, out var us).Should().BeTrue();
        us.Should().Be(new DateOnly(2026, 3, 5));
        DateValueParser.TryParse("03/05/2026", Vi, null, out var vi).Should().BeTrue();
        vi.Should().Be(new DateOnly(2026, 5, 3));
    }

    [Fact]
    public void Explicit_format_is_strict()
    {
        DateValueParser.TryParse("2026/03/05", Vi, "yyyy/MM/dd", out _).Should().BeTrue();
        DateValueParser.TryParse("05/03/2026", Vi, "yyyy/MM/dd", out _).Should().BeFalse();
    }

    [Fact]
    public void Excel_values_are_read_directly()
    {
        DateValueParser.TryParse(new DateTime(2026, 3, 5, 10, 0, 0), Vi, null, out var fromDate).Should().BeTrue();
        fromDate.Should().Be(new DateOnly(2026, 3, 5));
        DateValueParser.TryParse(46086d, Vi, null, out var fromSerial).Should().BeTrue();
        fromSerial.Should().Be(DateOnly.FromDateTime(DateTime.FromOADate(46086)));
    }

    [Theory]
    [InlineData("")]
    [InlineData("hôm qua")]
    [InlineData("31/02/2026")]
    [InlineData(null)]
    public void Invalid_values_are_rejected(string? text) =>
        DateValueParser.TryParse(text, Vi, null, out _).Should().BeFalse();

    [Fact]
    public void Detects_format_from_samples()
    {
        DateValueParser.DetectFormat(["05/03/2026", "25/12/2025", ""], Vi).Should().Be("d/M/yyyy");
        DateValueParser.DetectFormat(["2026-03-05", "2026-12-25"], Vi).Should().Be("yyyy-M-d");
        DateValueParser.DetectFormat([new DateTime(2026, 3, 5)], Vi).Should().BeNull("ô ngày của Excel không cần định dạng");
        DateValueParser.DetectFormat(["05/03/2026", "2026-03-05"], Vi).Should().BeNull("trộn định dạng → để parse linh hoạt");
    }
}
```

`tests/ProfitBrain.UnitTests/Datasets/NumberValueParserTests.cs`
```csharp
using System.Globalization;
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.UnitTests.Datasets;

public class NumberValueParserTests
{
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    private static readonly CultureInfo Us = CultureInfo.GetCultureInfo("en-US");

    [Theory]
    [InlineData("1.234.567,89", "1234567.89")]
    [InlineData("1234567.89", "1234567.89")]
    [InlineData("1.500", "1500")]
    [InlineData("1.5", "1.5")]
    [InlineData("1.500.000 đ", "1500000")]
    [InlineData("2.000.000₫", "2000000")]
    [InlineData("1 500 000 VND", "1500000")]
    [InlineData("-2.000", "-2000")]
    [InlineData("0,5", "0.5")]
    public void Vietnamese_numbers(string text, string expected)
    {
        NumberValueParser.TryParse(text, Vi, out var value).Should().BeTrue();
        value.Should().Be(decimal.Parse(expected, CultureInfo.InvariantCulture));
    }

    [Theory]
    [InlineData("1,234,567.89", "1234567.89")]
    [InlineData("1234,5", "1234.5")]
    [InlineData("$1,500", "1500")]
    public void Us_numbers(string text, string expected)
    {
        NumberValueParser.TryParse(text, Us, out var value).Should().BeTrue();
        value.Should().Be(decimal.Parse(expected, CultureInfo.InvariantCulture));
    }

    [Fact]
    public void Excel_numbers_are_read_directly()
    {
        NumberValueParser.TryParse(1234.5d, Vi, out var value).Should().BeTrue();
        value.Should().Be(1234.5m);
    }

    [Theory]
    [InlineData("abc")]
    [InlineData("1.2.3,4,5")]
    [InlineData("")]
    [InlineData(null)]
    public void Invalid_numbers_are_rejected(string? text) =>
        NumberValueParser.TryParse(text, Vi, out _).Should().BeFalse();
}
```
Run: `dotnet test tests/ProfitBrain.UnitTests --filter "DateValueParserTests|NumberValueParserTests"` → FAIL.

- [ ] **Step 5: `DateValueParser`, `NumberValueParser`, `CellText`**

`src/ProfitBrain.Application/Datasets/Parsing/DateValueParser.cs`
```csharp
using System.Globalization;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>
/// Đọc ngày linh hoạt: định dạng bắt đầu bằng năm luôn rõ nghĩa; dd/MM hay MM/dd theo culture.
/// Ô ngày và số serial của Excel đọc trực tiếp. Định dạng một chữ ("d", "M") chấp nhận cả 1 lẫn 2 chữ số.
/// </summary>
public static class DateValueParser
{
    private static readonly string[] YearFirst = ["yyyy-M-d", "yyyy/M/d", "yyyy.M.d"];
    private static readonly string[] DayFirst = ["d/M/yyyy", "d-M-yyyy", "d.M.yyyy"];
    private static readonly string[] MonthFirst = ["M/d/yyyy", "M-d-yyyy", "M.d.yyyy"];
    private static readonly string[] TimeSuffixes = ["", " H:m", " H:m:s", "'T'H:m", "'T'H:m:s"];

    // Khoảng hợp lệ của số serial ngày trong Excel (1900-01-01 … 9999-12-31).
    private const double MinOaDate = 1;
    private const double MaxOaDate = 2958465;

    public static IReadOnlyList<string> CandidateFormats(CultureInfo culture) =>
        [.. YearFirst, .. IsMonthFirst(culture) ? MonthFirst : DayFirst];

    public static bool TryParse(object? value, CultureInfo culture, string? format, out DateOnly date)
    {
        switch (value)
        {
            case DateTime dateTime:
                date = DateOnly.FromDateTime(dateTime);
                return true;
            case DateOnly dateOnly:
                date = dateOnly;
                return true;
            case double serial when serial is >= MinOaDate and <= MaxOaDate:
                date = DateOnly.FromDateTime(DateTime.FromOADate(serial));
                return true;
            case string text:
                return TryParseText(text.Trim(), culture, format, out date);
            default:
                date = default;
                return false;
        }
    }

    /// <summary>Định dạng đầu tiên đọc được mọi mẫu text; null nếu không có mẫu text hoặc các mẫu trộn định dạng.</summary>
    public static string? DetectFormat(IEnumerable<object?> samples, CultureInfo culture)
    {
        var texts = samples.OfType<string>().Select(s => s.Trim()).Where(s => s.Length > 0).ToList();
        if (texts.Count == 0)
            return null;
        return CandidateFormats(culture).FirstOrDefault(f => texts.All(t => TryParseText(t, culture, f, out _)));
    }

    private static bool TryParseText(string text, CultureInfo culture, string? format, out DateOnly date)
    {
        date = default;
        if (text.Length == 0)
            return false;

        var formats = format is null ? CandidateFormats(culture) : [format];
        foreach (var f in formats)
        foreach (var suffix in TimeSuffixes)
        {
            if (DateTime.TryParseExact(text, f + suffix, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
            {
                date = DateOnly.FromDateTime(parsed);
                return true;
            }
        }
        return false;
    }

    private static bool IsMonthFirst(CultureInfo culture)
    {
        var pattern = culture.DateTimeFormat.ShortDatePattern;
        return pattern.IndexOf('M') < pattern.IndexOf('d');
    }
}
```

`src/ProfitBrain.Application/Datasets/Parsing/NumberValueParser.cs`
```csharp
using System.Globalization;
using System.Text.RegularExpressions;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>
/// Đọc số theo culture, chấp nhận ký hiệu tiền tệ và khoảng trắng phân cách nghìn.
/// Với vi-VN: "1.500" là 1500 (nhóm 3 chữ số), "1.5" là 1,5 (một dấu chấm không theo nhóm → dấu thập phân kiểu quốc tế).
/// </summary>
public static partial class NumberValueParser
{
    public static bool TryParse(object? value, CultureInfo culture, out decimal number)
    {
        switch (value)
        {
            case decimal d:
                number = d;
                return true;
            case double x when double.IsFinite(x) && Math.Abs(x) < 7.9e27:
                number = (decimal)x;
                return true;
            case int i:
                number = i;
                return true;
            case long l:
                number = l;
                return true;
            case string text:
                return TryParseText(text, culture, out number);
            default:
                number = 0;
                return false;
        }
    }

    private static bool TryParseText(string raw, CultureInfo culture, out decimal number)
    {
        number = 0;
        var text = CurrencyRegex().Replace(raw, string.Empty).Replace(" ", string.Empty).Replace(" ", string.Empty);
        if (text.Length == 0)
            return false;

        var decimalSeparator = culture.NumberFormat.NumberDecimalSeparator;
        var groupSeparator = culture.NumberFormat.NumberGroupSeparator;

        if (text.Contains(decimalSeparator))
            return decimal.TryParse(text, NumberStyles.Number, culture, out number);

        if (groupSeparator.Length > 0 && text.Contains(groupSeparator))
        {
            var grouped = new Regex($@"^[-+]?\d{{1,3}}({Regex.Escape(groupSeparator)}\d{{3}})+$");
            if (grouped.IsMatch(text))
                return decimal.TryParse(text, NumberStyles.Number, culture, out number);

            var separators = text.Split(groupSeparator).Length - 1;
            return separators == 1 && decimal.TryParse(text.Replace(groupSeparator, "."), NumberStyles.Number,
                CultureInfo.InvariantCulture, out number);
        }

        return decimal.TryParse(text, NumberStyles.Number, culture, out number);
    }

    [GeneratedRegex(@"(?i)vn[dđ]|[đ₫$]")]
    private static partial Regex CurrencyRegex();
}
```

`src/ProfitBrain.Application/Datasets/Parsing/CellText.cs`
```csharp
using System.Globalization;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>Chuyển giá trị ô (string/double/DateTime/bool của CSV hoặc Excel) thành text để hiển thị hoặc lưu.</summary>
public static class CellText
{
    public static string? Format(object? value) => value switch
    {
        null => null,
        string s => string.IsNullOrWhiteSpace(s) ? null : s.Trim(),
        DateTime d => d.TimeOfDay == TimeSpan.Zero ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : d.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
        IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
        _ => value.ToString()
    };
}
```
Run lại → PASS. (Nếu "1.2.3,4,5" không bị từ chối: `decimal.TryParse` vi-VN với 2 dấu "," phải false — nếu true, kiểm tra thêm `text.Split(decimalSeparator).Length > 2 → false` trước khi parse.)

- [ ] **Step 6: Test RowMapper, SchemaRules, FileSignature (fail)**

`tests/ProfitBrain.UnitTests/Datasets/RowMapperTests.cs`
```csharp
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.UnitTests.Datasets;

public class RowMapperTests
{
    private static readonly string[] Headers = ["Ngày", "Mã SP", "Doanh thu", "SL", "Ghi chú"];
    private static readonly DatasetSchema Schema = new("vi-VN", null,
        new Dictionary<string, string>
        {
            ["txn_date"] = "ngày", // khác hoa thường vẫn khớp
            ["product_code"] = "Mã SP",
            ["revenue"] = "Doanh thu",
            ["quantity"] = "SL"
        },
        ["Ghi chú"]);

    [Fact]
    public void Maps_a_valid_row()
    {
        var errors = new ImportErrorCollector();
        var row = new RowMapper(Headers, Schema).Map(["05/03/2026", 1001d, "1.234.567,5", "2", "Khách quen"], 2, errors);

        errors.HasErrors.Should().BeFalse();
        row.Should().NotBeNull();
        row!.TxnDate.Should().Be(new DateOnly(2026, 3, 5));
        row.ProductCode.Should().Be("1001");
        row.Revenue.Should().Be(1234567.5m);
        row.Quantity.Should().Be(2);
        row.Extra.Should().BeEquivalentTo(new Dictionary<string, string?> { ["Ghi chú"] = "Khách quen" });
    }

    [Fact]
    public void Reports_every_error_of_a_row_with_row_number_and_column()
    {
        var errors = new ImportErrorCollector();
        var row = new RowMapper(Headers, Schema).Map(["hôm qua", "SP1", "", "abc", null], 7, errors);

        row.Should().BeNull();
        errors.Total.Should().Be(3);
        errors.ToReport().Errors.Should().BeEquivalentTo(new[]
        {
            new RowError(7, "Ngày", "hôm qua", "Ngày không hợp lệ"),
            new RowError(7, "Doanh thu", null, "Thiếu giá trị bắt buộc"),
            new RowError(7, "SL", "abc", "Không phải số hợp lệ")
        });
    }

    [Fact]
    public void Rejects_text_longer_than_limit()
    {
        var errors = new ImportErrorCollector();
        new RowMapper(Headers, Schema).Map(["05/03/2026", new string('x', 501), "1", null, null], 3, errors);

        errors.ToReport().Errors.Should().ContainSingle(e => e.Column == "Mã SP" && e.Message.Contains("500"));
    }

    [Fact]
    public void Error_collector_counts_all_but_stores_up_to_limit()
    {
        var errors = new ImportErrorCollector(maxStored: 2);
        for (var i = 0; i < 5; i++)
            errors.Add(new RowError(i, null, null, "x"));

        errors.Total.Should().Be(5);
        errors.ToReport().Errors.Should().HaveCount(2);
        errors.ToReport().TotalErrors.Should().Be(5);
    }

    [Theory]
    [InlineData(new object?[] { null, "", "  " }, true)]
    [InlineData(new object?[] { null, "x" }, false)]
    [InlineData(new object?[] { 0d }, false)]
    public void Blank_rows(object?[] cells, bool blank) => RowMapper.IsBlank(cells).Should().Be(blank);
}
```

`tests/ProfitBrain.UnitTests/Datasets/SchemaRulesTests.cs`
```csharp
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.UnitTests.Datasets;

public class SchemaRulesTests
{
    private static DatasetSchema Schema(Dictionary<string, string> columns, string[]? extra = null,
        string culture = "vi-VN", string? dateFormat = null) => new(culture, dateFormat, columns, extra ?? []);

    [Fact]
    public void Valid_mapping_has_no_errors()
    {
        var schema = Schema(new() { ["txn_date"] = "Ngày", ["revenue"] = "Doanh thu" }, ["Ghi chú"]);

        SchemaRules.Validate(schema, ["Ngày", "Doanh thu", "Ghi chú"]).Should().BeEmpty();
    }

    [Fact]
    public void Missing_required_fields_are_reported_per_field()
    {
        var errors = SchemaRules.Validate(Schema(new() { ["product_code"] = "Mã" }), null);

        errors.Select(e => e.Property).Should().BeEquivalentTo(["columns.txn_date", "columns.revenue"]);
    }

    [Fact]
    public void Unknown_field_duplicate_column_and_missing_header_are_reported()
    {
        var schema = Schema(new() { ["txn_date"] = "Ngày", ["revenue"] = "Tiền", ["cost"] = "tiền", ["bogus"] = "X" },
            ["Không có"]);

        var errors = SchemaRules.Validate(schema, ["Ngày", "Tiền", "X"]);

        errors.Should().Contain(e => e.Property == "columns.bogus");
        errors.Should().Contain(e => e.Property == "columns" && e.Message.Contains("Tiền"));
        errors.Should().Contain(e => e.Property == "extraColumns" && e.Message.Contains("Không có"));
    }

    [Fact]
    public void Invalid_culture_and_date_format_are_reported()
    {
        var errors = SchemaRules.Validate(
            Schema(new() { ["txn_date"] = "Ngày", ["revenue"] = "DT" }, culture: "xx-NOPE", dateFormat: "abc"), null);

        errors.Select(e => e.Property).Should().BeEquivalentTo(["culture", "dateFormat"]);
    }

    [Fact]
    public void Normalize_trims_and_fills_defaults()
    {
        var normalized = SchemaRules.Normalize(new DatasetSchema(" ", " ", new Dictionary<string, string>
        {
            [" revenue "] = " Doanh thu "
        }, null!));

        normalized.Culture.Should().Be("vi-VN");
        normalized.DateFormat.Should().BeNull();
        normalized.Columns.Should().Equal(new Dictionary<string, string> { ["revenue"] = "Doanh thu" });
        normalized.ExtraColumns.Should().BeEmpty();
    }
}
```

`tests/ProfitBrain.UnitTests/Datasets/FileSignatureTests.cs`
```csharp
using System.Text;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.UnitTests.Datasets;

public class FileSignatureTests
{
    [Fact]
    public void Detects_utf8_csv_with_or_without_bom()
    {
        FileSignature.Detect("a.csv", Encoding.UTF8.GetBytes("Ngày,Doanh thu\n")).Should().Be(DatasetFileFormat.Csv);
        FileSignature.Detect("a.CSV", [0xEF, 0xBB, 0xBF, .. "a,b"u8.ToArray()]).Should().Be(DatasetFileFormat.Csv);
    }

    [Fact]
    public void Accepts_csv_head_cut_in_the_middle_of_a_multibyte_character()
    {
        var bytes = Encoding.UTF8.GetBytes("Ngày");
        FileSignature.Detect("a.csv", bytes.AsSpan(0, bytes.Length - 1)).Should().Be(DatasetFileFormat.Csv);
    }

    [Fact]
    public void Detects_xlsx_by_zip_signature()
    {
        FileSignature.Detect("a.xlsx", [0x50, 0x4B, 0x03, 0x04, 0x14, 0x00]).Should().Be(DatasetFileFormat.Xlsx);
    }

    [Theory]
    [InlineData("a.xlsx", new byte[] { 0x61, 0x2C, 0x62 })]        // text đổi đuôi thành .xlsx
    [InlineData("a.csv", new byte[] { 0x50, 0x4B, 0x03, 0x04, 0x00 })] // zip đổi đuôi thành .csv (có byte 0)
    [InlineData("a.csv", new byte[] { 0xFF, 0xFE, 0x61, 0x00 })]    // UTF-16
    [InlineData("a.txt", new byte[] { 0x61 })]
    [InlineData("a.xls", new byte[] { 0xD0, 0xCF, 0x11, 0xE0 })]
    public void Rejects_everything_else(string fileName, byte[] head) =>
        FileSignature.Detect(fileName, head).Should().BeNull();
}
```
Run → FAIL (build error).

- [ ] **Step 7: `ImportErrorCollector`, `RowMapper`, `SchemaRules`, `HeaderRules`, `FileSignature`**

`src/ProfitBrain.Application/Datasets/Parsing/ImportErrorCollector.cs`
```csharp
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>Đếm mọi lỗi nhưng chỉ giữ tối đa <c>maxStored</c> lỗi đầu để báo cáo không phình to.</summary>
public sealed class ImportErrorCollector(int maxStored = DatasetLimits.MaxStoredErrors)
{
    private readonly List<RowError> _errors = [];

    public int Total { get; private set; }

    public bool HasErrors => Total > 0;

    public void Add(RowError error)
    {
        Total++;
        if (_errors.Count < maxStored)
            _errors.Add(error);
    }

    public ImportErrorReport ToReport() => new(Total, null, _errors.ToList());
}
```

`src/ProfitBrain.Application/Datasets/Parsing/RowMapper.cs`
```csharp
using System.Globalization;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

public sealed record FactRow(
    DateOnly TxnDate,
    decimal Revenue,
    string? ProductCode,
    string? ProductName,
    string? Category,
    string? Region,
    string? Channel,
    string? CustomerSegment,
    decimal? Quantity,
    decimal? Cost,
    decimal? Discount,
    IReadOnlyDictionary<string, string?>? Extra);

/// <summary>Chuyển một dòng của file thành <see cref="FactRow"/> theo mapping; gom mọi lỗi của dòng.</summary>
public sealed class RowMapper
{
    private const int MaxErrorValueLength = 100;

    private readonly IReadOnlyList<string> _headers;
    private readonly CultureInfo _culture;
    private readonly string? _dateFormat;
    private readonly Dictionary<string, int> _fieldIndex;
    private readonly (string Name, int Index)[] _extra;

    public RowMapper(IReadOnlyList<string> headers, DatasetSchema schema)
    {
        _headers = headers;
        _culture = CultureInfo.GetCultureInfo(schema.Culture);
        _dateFormat = schema.DateFormat;
        _fieldIndex = schema.Columns.ToDictionary(c => c.Key, c => IndexOf(headers, c.Value));
        _extra = schema.ExtraColumns.Select(c => (c, IndexOf(headers, c))).ToArray();
    }

    public static bool IsBlank(IReadOnlyList<object?> cells) =>
        cells.All(c => c is null || c is string s && string.IsNullOrWhiteSpace(s));

    /// <returns>null nếu dòng có lỗi (lỗi đã được thêm vào <paramref name="errors"/>).</returns>
    public FactRow? Map(IReadOnlyList<object?> cells, int rowNumber, ImportErrorCollector errors)
    {
        var before = errors.Total;

        var txnDate = ReadDate(DatasetFields.TxnDate, cells, rowNumber, errors);
        var revenue = ReadDecimal(DatasetFields.Revenue, cells, rowNumber, errors, required: true);
        var productCode = ReadText(DatasetFields.ProductCode, cells, rowNumber, errors);
        var productName = ReadText(DatasetFields.ProductName, cells, rowNumber, errors);
        var category = ReadText(DatasetFields.Category, cells, rowNumber, errors);
        var region = ReadText(DatasetFields.Region, cells, rowNumber, errors);
        var channel = ReadText(DatasetFields.Channel, cells, rowNumber, errors);
        var segment = ReadText(DatasetFields.CustomerSegment, cells, rowNumber, errors);
        var quantity = ReadDecimal(DatasetFields.Quantity, cells, rowNumber, errors, required: false);
        var cost = ReadDecimal(DatasetFields.Cost, cells, rowNumber, errors, required: false);
        var discount = ReadDecimal(DatasetFields.Discount, cells, rowNumber, errors, required: false);

        Dictionary<string, string?>? extra = null;
        foreach (var (name, index) in _extra)
        {
            var text = CellText.Format(Cell(cells, index));
            if (text is { Length: > DatasetLimits.MaxCellLength })
            {
                errors.Add(TooLong(rowNumber, name, text));
                continue;
            }
            (extra ??= [])[name] = text;
        }

        if (errors.Total > before)
            return null;

        return new FactRow(txnDate!.Value, revenue!.Value, productCode, productName, category, region, channel, segment,
            quantity, cost, discount, extra);
    }

    private DateOnly? ReadDate(string field, IReadOnlyList<object?> cells, int row, ImportErrorCollector errors)
    {
        var value = Cell(cells, _fieldIndex[field]);
        if (IsEmpty(value))
        {
            errors.Add(new RowError(row, ColumnOf(field), null, "Thiếu giá trị bắt buộc"));
            return null;
        }
        if (DateValueParser.TryParse(value, _culture, _dateFormat, out var date))
            return date;
        errors.Add(new RowError(row, ColumnOf(field), Shorten(value), "Ngày không hợp lệ"));
        return null;
    }

    private decimal? ReadDecimal(string field, IReadOnlyList<object?> cells, int row, ImportErrorCollector errors, bool required)
    {
        if (!_fieldIndex.TryGetValue(field, out var index))
            return null;
        var value = Cell(cells, index);
        if (IsEmpty(value))
        {
            if (required)
                errors.Add(new RowError(row, ColumnOf(field), null, "Thiếu giá trị bắt buộc"));
            return null;
        }
        if (NumberValueParser.TryParse(value, _culture, out var number))
            return number;
        errors.Add(new RowError(row, ColumnOf(field), Shorten(value), "Không phải số hợp lệ"));
        return null;
    }

    private string? ReadText(string field, IReadOnlyList<object?> cells, int row, ImportErrorCollector errors)
    {
        if (!_fieldIndex.TryGetValue(field, out var index))
            return null;
        var text = CellText.Format(Cell(cells, index));
        if (text is { Length: > DatasetLimits.MaxCellLength })
        {
            errors.Add(TooLong(row, ColumnOf(field), text));
            return null;
        }
        return text;
    }

    private static RowError TooLong(int row, string column, string text) =>
        new(row, column, text[..MaxErrorValueLength], $"Dài quá {DatasetLimits.MaxCellLength} ký tự");

    private string ColumnOf(string field) => _headers[_fieldIndex[field]];

    private static object? Cell(IReadOnlyList<object?> cells, int index) => index < cells.Count ? cells[index] : null;

    private static bool IsEmpty(object? value) => value is null || value is string s && string.IsNullOrWhiteSpace(s);

    private static string? Shorten(object? value)
    {
        var text = CellText.Format(value);
        return text is { Length: > MaxErrorValueLength } ? text[..MaxErrorValueLength] : text;
    }

    private static int IndexOf(IReadOnlyList<string> headers, string column)
    {
        for (var i = 0; i < headers.Count; i++)
        {
            if (string.Equals(headers[i].Trim(), column.Trim(), StringComparison.OrdinalIgnoreCase))
                return i;
        }
        throw new InvalidDatasetFileException($"File không có cột '{column}'.");
    }
}
```

`src/ProfitBrain.Application/Datasets/Parsing/SchemaRules.cs`
```csharp
using System.Globalization;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

public sealed record SchemaError(string Property, string Message);

/// <summary>Kiểm tra mapping: đủ trường bắt buộc, trường tồn tại, không chọn trùng cột, cột có trong file.</summary>
public static class SchemaRules
{
    private const int MaxDateFormatLength = 50;

    /// <summary>Trim tên, điền culture mặc định, thay null bằng rỗng (JSON từ client có thể thiếu trường).</summary>
    public static DatasetSchema Normalize(DatasetSchema schema) => new(
        string.IsNullOrWhiteSpace(schema.Culture) ? DatasetSchema.DefaultCulture : schema.Culture.Trim(),
        string.IsNullOrWhiteSpace(schema.DateFormat) ? null : schema.DateFormat.Trim(),
        (schema.Columns ?? new Dictionary<string, string>())
            .Where(c => !string.IsNullOrWhiteSpace(c.Key))
            .ToDictionary(c => c.Key.Trim(), c => c.Value?.Trim() ?? string.Empty),
        (schema.ExtraColumns ?? []).Where(c => !string.IsNullOrWhiteSpace(c)).Select(c => c.Trim()).ToList());

    /// <param name="headers">Tiêu đề của file; null khi chỉ lưu mapping cho lần upload sau.</param>
    public static IReadOnlyList<SchemaError> Validate(DatasetSchema schema, IReadOnlyList<string>? headers)
    {
        List<SchemaError> errors = [];

        if (!IsValidCulture(schema.Culture))
            errors.Add(new("culture", $"Culture '{schema.Culture}' không hợp lệ"));

        if (schema.DateFormat is { } format &&
            (format.Length > MaxDateFormatLength || !format.Contains('y') || !format.Contains('M') || !format.Contains('d')))
            errors.Add(new("dateFormat", "Định dạng ngày phải có năm (y), tháng (M) và ngày (d)"));

        foreach (var field in DatasetFields.All.Where(f => f.Required && !schema.Columns.ContainsKey(f.Key)))
            errors.Add(new($"columns.{field.Key}", $"Bắt buộc chọn cột cho '{field.Label}'"));

        foreach (var (key, column) in schema.Columns)
        {
            if (DatasetFields.Find(key) is null)
                errors.Add(new($"columns.{key}", $"Trường '{key}' không tồn tại"));
            else if (string.IsNullOrWhiteSpace(column))
                errors.Add(new($"columns.{key}", "Tên cột không được để trống"));
        }

        var duplicates = schema.Columns.Values.Concat(schema.ExtraColumns)
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .GroupBy(c => c.Trim(), StringComparer.OrdinalIgnoreCase)
            .Where(g => g.Count() > 1)
            .Select(g => g.Key);
        foreach (var column in duplicates)
            errors.Add(new("columns", $"Cột '{column}' được chọn nhiều lần"));

        if (headers is not null)
        {
            var available = new HashSet<string>(headers.Select(h => h.Trim()), StringComparer.OrdinalIgnoreCase);
            foreach (var (key, column) in schema.Columns.Where(c => !string.IsNullOrWhiteSpace(c.Value)))
            {
                if (!available.Contains(column.Trim()))
                    errors.Add(new($"columns.{key}", $"File không có cột '{column}'"));
            }
            foreach (var column in schema.ExtraColumns.Where(c => !available.Contains(c.Trim())))
                errors.Add(new("extraColumns", $"File không có cột '{column}'"));
        }

        return errors;
    }

    private static bool IsValidCulture(string culture)
    {
        try
        {
            return !CultureInfo.GetCultureInfo(culture, predefinedOnly: true).Equals(CultureInfo.InvariantCulture);
        }
        catch (CultureNotFoundException)
        {
            return false;
        }
    }
}
```

`src/ProfitBrain.Application/Datasets/Parsing/HeaderRules.cs`
```csharp
namespace ProfitBrain.Application.Datasets.Parsing;

public static class HeaderRules
{
    /// <summary>Tiêu đề phải có, không trống ở giữa, không trùng, không quá số cột cho phép.</summary>
    public static void EnsureValid(IReadOnlyList<string> headers)
    {
        if (headers.Count == 0)
            throw new InvalidDatasetFileException("File không có dòng tiêu đề.");
        if (headers.Count > DatasetLimits.MaxColumns)
            throw new InvalidDatasetFileException(
                $"File có {headers.Count} cột, vượt giới hạn {DatasetLimits.MaxColumns} cột.");

        for (var i = 0; i < headers.Count; i++)
        {
            if (string.IsNullOrWhiteSpace(headers[i]))
                throw new InvalidDatasetFileException($"Cột thứ {i + 1} không có tiêu đề.");
        }

        var duplicate = headers.GroupBy(h => h.Trim(), StringComparer.OrdinalIgnoreCase).FirstOrDefault(g => g.Count() > 1);
        if (duplicate is not null)
            throw new InvalidDatasetFileException($"Tiêu đề cột '{duplicate.Key}' bị trùng.");
    }

    /// <summary>Bỏ các ô tiêu đề trống ở cuối (Excel hay có cột đã định dạng nhưng không có dữ liệu).</summary>
    public static IReadOnlyList<string> TrimTrailingBlank(IEnumerable<string?> headers)
    {
        var list = headers.Select(h => h?.Trim() ?? string.Empty).ToList();
        while (list.Count > 0 && list[^1].Length == 0)
            list.RemoveAt(list.Count - 1);
        return list;
    }
}
```

`src/ProfitBrain.Application/Datasets/Parsing/FileSignature.cs`
```csharp
using System.Text.Unicode;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>Xác định định dạng theo đuôi file + magic bytes của phần đầu file (không tin đuôi file đơn thuần).</summary>
public static class FileSignature
{
    public const int HeadLength = 8192;

    private static ReadOnlySpan<byte> ZipSignature => [0x50, 0x4B, 0x03, 0x04];

    public static DatasetFileFormat? Detect(string fileName, ReadOnlySpan<byte> head) =>
        Path.GetExtension(fileName).ToLowerInvariant() switch
        {
            ".xlsx" when head.StartsWith(ZipSignature) => DatasetFileFormat.Xlsx,
            ".csv" when LooksLikeUtf8Text(head) => DatasetFileFormat.Csv,
            _ => null
        };

    private static bool LooksLikeUtf8Text(ReadOnlySpan<byte> head)
    {
        if (head.IsEmpty || head.Contains((byte)0))
            return false;
        // Phần đầu có thể cắt ngang một ký tự UTF-8 (tối đa 4 byte) → thử bỏ tối đa 3 byte cuối.
        for (var cut = 0; cut <= Math.Min(3, head.Length - 1); cut++)
        {
            if (Utf8.IsValid(head[..^cut]))
                return true;
        }
        return false;
    }
}
```
Run: `dotnet test tests/ProfitBrain.UnitTests --filter "RowMapperTests|SchemaRulesTests|FileSignatureTests"` → PASS.

- [ ] **Step 8: Reader interface + `DatasetAnalysis`**

`src/ProfitBrain.Application/Datasets/Parsing/ITabularFileReader.cs`
```csharp
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>Đọc file bảng theo từng dòng (stream), không nạp cả file vào bộ nhớ.</summary>
public interface ITabularFileReader : IDisposable
{
    IReadOnlyList<string> Headers { get; }

    /// <summary>Sang dòng dữ liệu kế tiếp; false khi hết file.</summary>
    bool Read();

    /// <summary>Giá trị các ô của dòng hiện tại: string, double, DateTime, bool hoặc null.</summary>
    IReadOnlyList<object?> Current { get; }

    /// <summary>Số dòng trong file (dòng tiêu đề = 1), dùng cho báo cáo lỗi.</summary>
    int RowNumber { get; }
}

public interface ITabularFileReaderFactory
{
    /// <exception cref="InvalidDatasetFileException">File hỏng, sai cấu trúc hoặc vượt giới hạn an toàn.</exception>
    ITabularFileReader Open(string path, DatasetFileFormat format);
}
```

`src/ProfitBrain.Application/Datasets/Parsing/DatasetAnalysis.cs`
```csharp
using System.Globalization;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

public static class DatasetAnalysis
{
    /// <summary>Dựng gợi ý mapping (kể cả định dạng ngày phát hiện được) và dòng mẫu dạng text.</summary>
    public static DetectedColumns Build(IReadOnlyList<string> headers, IReadOnlyList<IReadOnlyList<object?>> samples,
        string culture)
    {
        var columns = MappingSuggester.Suggest(headers);
        string? dateFormat = null;
        if (columns.TryGetValue(DatasetFields.TxnDate, out var dateHeader))
        {
            var index = headers.ToList().IndexOf(dateHeader);
            dateFormat = DateValueParser.DetectFormat(samples.Select(r => index < r.Count ? r[index] : null),
                CultureInfo.GetCultureInfo(culture));
        }

        var sampleText = samples
            .Select(r => (IReadOnlyList<string?>)headers.Select((_, i) => i < r.Count ? CellText.Format(r[i]) : null).ToList())
            .ToList();
        return new DetectedColumns(headers, new DatasetSchema(culture, dateFormat, columns, []), sampleText);
    }
}
```

- [ ] **Step 9: Test reader CSV/XLSX (fail)**

`tests/ProfitBrain.UnitTests/Datasets/TabularReaderTests.cs`
```csharp
using System.IO.Compression;
using System.Text;
using ClosedXML.Excel;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Infrastructure.Datasets.Files;

namespace ProfitBrain.UnitTests.Datasets;

public sealed class TabularReaderTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("pb-reader-").FullName;
    private readonly TabularFileReaderFactory _factory = new();

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public void CsvReader_reads_headers_rows_and_row_numbers()
    {
        var path = WriteText("a.csv", "Ngày,Doanh thu,Ghi chú\n05/03/2026,\"1.234,5\",\"có, dấu phẩy\"\n\n06/03/2026,10,\n");

        using var reader = _factory.Open(path, DatasetFileFormat.Csv);

        reader.Headers.Should().Equal("Ngày", "Doanh thu", "Ghi chú");
        reader.Read().Should().BeTrue();
        reader.Current.Should().Equal("05/03/2026", "1.234,5", "có, dấu phẩy");
        reader.RowNumber.Should().Be(2);
        ReadNonBlank(reader).Should().Be(4, "dòng trống bị bỏ qua nhưng số dòng vẫn đúng với file");
    }

    [Fact]
    public void CsvReader_detects_semicolon_and_strips_bom()
    {
        var path = Path.Combine(_dir, "excel-vn.csv");
        File.WriteAllText(path, "Ngày;Doanh thu\r\n05/03/2026;1.500.000\r\n", new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));

        using var reader = _factory.Open(path, DatasetFileFormat.Csv);

        reader.Headers.Should().Equal("Ngày", "Doanh thu");
        reader.Read().Should().BeTrue();
        reader.Current.Should().Equal("05/03/2026", "1.500.000");
    }

    [Fact]
    public void CsvReader_rejects_duplicate_headers_and_invalid_utf8()
    {
        var duplicate = WriteText("dup.csv", "A,a\n1,2\n");
        var act = () => _factory.Open(duplicate, DatasetFileFormat.Csv);
        act.Should().Throw<InvalidDatasetFileException>().WithMessage("*'a'*trùng*");

        var latin1 = Path.Combine(_dir, "latin1.csv");
        File.WriteAllBytes(latin1, [.. "Ng"u8.ToArray(), 0xE0, (byte)'y', (byte)'\n', (byte)'1', (byte)'\n']);
        var actLatin1 = () =>
        {
            using var reader = _factory.Open(latin1, DatasetFileFormat.Csv);
            while (reader.Read()) { }
        };
        actLatin1.Should().Throw<InvalidDatasetFileException>().WithMessage("*UTF-8*");
    }

    [Fact]
    public void XlsxReader_returns_typed_cells()
    {
        var path = WriteXlsx(sheet =>
        {
            sheet.Cell(1, 1).Value = "Ngày";
            sheet.Cell(1, 2).Value = "Doanh thu";
            sheet.Cell(1, 3).Value = "Mã SP";
            sheet.Cell(2, 1).Value = new DateTime(2026, 3, 5);
            sheet.Cell(2, 2).Value = 1234.5;
            sheet.Cell(2, 3).Value = "SP01";
        });

        using var reader = _factory.Open(path, DatasetFileFormat.Xlsx);

        reader.Headers.Should().Equal("Ngày", "Doanh thu", "Mã SP");
        reader.Read().Should().BeTrue();
        reader.Current[0].Should().Be(new DateTime(2026, 3, 5));
        reader.Current[1].Should().Be(1234.5d);
        reader.Current[2].Should().Be("SP01");
        reader.RowNumber.Should().Be(2);
    }

    [Fact]
    public void XlsxReader_trims_trailing_blank_headers_and_keeps_blank_rows_detectable()
    {
        var path = WriteXlsx(sheet =>
        {
            sheet.Cell(1, 1).Value = "Ngày";
            sheet.Cell(1, 2).Value = "Doanh thu";
            sheet.Cell(1, 5).Style.Fill.BackgroundColor = XLColor.Yellow; // ô định dạng nhưng trống
            sheet.Cell(2, 1).Value = "05/03/2026";
            sheet.Cell(2, 2).Value = 10;
            sheet.Cell(4, 1).Value = "06/03/2026";
            sheet.Cell(4, 2).Value = 20;
        });

        using var reader = _factory.Open(path, DatasetFileFormat.Xlsx);

        reader.Headers.Should().Equal("Ngày", "Doanh thu");
        ReadNonBlank(reader).Should().Be(4);
    }

    [Fact]
    public void XlsxReader_skips_empty_first_sheet()
    {
        var path = Path.Combine(_dir, "two-sheets.xlsx");
        using (var workbook = new XLWorkbook())
        {
            workbook.AddWorksheet("Trống");
            var data = workbook.AddWorksheet("Dữ liệu");
            data.Cell(1, 1).Value = "Ngày";
            data.Cell(1, 2).Value = "Doanh thu";
            workbook.SaveAs(path);
        }

        using var reader = _factory.Open(path, DatasetFileFormat.Xlsx);

        reader.Headers.Should().Equal("Ngày", "Doanh thu");
    }

    [Fact]
    public void XlsxReader_rejects_corrupt_files_and_zip_bombs()
    {
        var corrupt = Path.Combine(_dir, "corrupt.xlsx");
        File.WriteAllBytes(corrupt, [0x50, 0x4B, 0x03, 0x04, 1, 2, 3]);
        var act = () => _factory.Open(corrupt, DatasetFileFormat.Xlsx);
        act.Should().Throw<InvalidDatasetFileException>();

        var bomb = Path.Combine(_dir, "bomb.xlsx");
        using (var zip = ZipFile.Open(bomb, ZipArchiveMode.Create))
        {
            using var entry = zip.CreateEntry("xl/worksheets/sheet1.xml", CompressionLevel.SmallestSize).Open();
            var zeros = new byte[1024 * 1024];
            for (var i = 0; i < 20; i++) entry.Write(zeros);
        }
        var actBomb = () => XlsxSafety.EnsureWithinLimits(bomb, maxUncompressedBytes: 10 * 1024 * 1024);
        actBomb.Should().Throw<InvalidDatasetFileException>().WithMessage("*giải nén*");
    }

    private static int ReadNonBlank(ITabularFileReader reader)
    {
        var last = reader.RowNumber;
        while (reader.Read())
        {
            if (!RowMapper.IsBlank(reader.Current))
                last = reader.RowNumber;
        }
        return last;
    }

    private string WriteText(string name, string content)
    {
        var path = Path.Combine(_dir, name);
        File.WriteAllText(path, content, new UTF8Encoding(false));
        return path;
    }

    private string WriteXlsx(Action<IXLWorksheet> fill)
    {
        var path = Path.Combine(_dir, $"{Guid.NewGuid():N}.xlsx");
        using var workbook = new XLWorkbook();
        fill(workbook.AddWorksheet("Sheet1"));
        workbook.SaveAs(path);
        return path;
    }
}
```
Run → FAIL (build error).

- [ ] **Step 10: Reader CSV/XLSX + file tạm**

`src/ProfitBrain.Infrastructure/Datasets/Files/CsvTabularFileReader.cs`
```csharp
using System.Globalization;
using System.Text;
using CsvHelper;
using CsvHelper.Configuration;
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.Infrastructure.Datasets.Files;

/// <summary>CSV UTF-8 (có hoặc không BOM), tự nhận dấu phân cách , ; tab |.</summary>
internal sealed class CsvTabularFileReader : ITabularFileReader
{
    private readonly StreamReader _stream;
    private readonly CsvReader _csv;
    private object?[] _current = [];

    public CsvTabularFileReader(string path)
    {
        _stream = new StreamReader(path, new UTF8Encoding(false, throwOnInvalidBytes: true),
            detectEncodingFromByteOrderMarks: true);
        var config = new CsvConfiguration(CultureInfo.InvariantCulture)
        {
            DetectDelimiter = true,
            DetectDelimiterValues = [",", ";", "\t", "|"],
            BadDataFound = null,
            MissingFieldFound = null
        };
        _csv = new CsvReader(_stream, config);

        try
        {
            if (!Advance())
                throw new InvalidDatasetFileException("File không có dòng tiêu đề.");
            Headers = HeaderRules.TrimTrailingBlank(_csv.Parser.Record ?? []);
            HeaderRules.EnsureValid(Headers);
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    public IReadOnlyList<string> Headers { get; }

    public IReadOnlyList<object?> Current => _current;

    public int RowNumber => _csv.Parser.RawRow;

    public bool Read()
    {
        if (!Advance())
            return false;
        _current = [.. _csv.Parser.Record ?? []];
        return true;
    }

    private bool Advance()
    {
        try
        {
            return _csv.Read();
        }
        catch (DecoderFallbackException)
        {
            throw new InvalidDatasetFileException("File CSV không phải mã hóa UTF-8. Hãy lưu lại với \"CSV UTF-8\".");
        }
    }

    public void Dispose()
    {
        _csv.Dispose();
        _stream.Dispose();
    }
}
```

`src/ProfitBrain.Infrastructure/Datasets/Files/XlsxSafety.cs`
```csharp
using System.IO.Compression;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.Infrastructure.Datasets.Files;

internal static class XlsxSafety
{
    /// <summary>Chặn zip bomb: tổng dung lượng giải nén (khai báo trong ZIP) không vượt giới hạn.</summary>
    public static void EnsureWithinLimits(string path, long maxUncompressedBytes = DatasetLimits.MaxUncompressedXlsxBytes)
    {
        try
        {
            using var zip = ZipFile.OpenRead(path);
            long total = 0;
            foreach (var entry in zip.Entries)
            {
                total += entry.Length;
                if (total > maxUncompressedBytes)
                    throw new InvalidDatasetFileException("File Excel khi giải nén quá lớn, không thể xử lý.");
            }
        }
        catch (InvalidDataException)
        {
            throw new InvalidDatasetFileException("File Excel bị hỏng hoặc không đúng định dạng .xlsx.");
        }
    }
}
```

`src/ProfitBrain.Infrastructure/Datasets/Files/XlsxTabularFileReader.cs`
```csharp
using System.Text;
using ExcelDataReader;
using ProfitBrain.Application.Datasets.Parsing;

namespace ProfitBrain.Infrastructure.Datasets.Files;

/// <summary>
/// Đọc .xlsx dạng stream bằng ExcelDataReader (không nạp cả workbook như ClosedXML).
/// Lấy sheet đầu tiên có dữ liệu; dòng đầu tiên không trống là tiêu đề.
/// </summary>
internal sealed class XlsxTabularFileReader : ITabularFileReader
{
    static XlsxTabularFileReader() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    private readonly FileStream _file;
    private readonly IExcelDataReader _reader;
    private object?[] _current = [];
    private int _row;

    public XlsxTabularFileReader(string path)
    {
        XlsxSafety.EnsureWithinLimits(path);
        _file = File.OpenRead(path);
        try
        {
            _reader = ExcelReaderFactory.CreateOpenXmlReader(_file);
            Headers = ReadHeaders();
            HeaderRules.EnsureValid(Headers);
        }
        catch (Exception e)
        {
            _reader?.Dispose();
            _file.Dispose();
            if (e is InvalidDatasetFileException)
                throw;
            throw new InvalidDatasetFileException("File Excel bị hỏng hoặc không đúng định dạng .xlsx.");
        }
    }

    public IReadOnlyList<string> Headers { get; }

    public IReadOnlyList<object?> Current => _current;

    public int RowNumber => _row;

    public bool Read()
    {
        if (!_reader.Read())
            return false;
        _row++;
        _current = ReadCells();
        return true;
    }

    public void Dispose()
    {
        _reader.Dispose();
        _file.Dispose();
    }

    private IReadOnlyList<string> ReadHeaders()
    {
        do
        {
            _row = 0;
            while (_reader.Read())
            {
                _row++;
                var cells = ReadCells();
                if (!RowMapper.IsBlank(cells))
                    return HeaderRules.TrimTrailingBlank(cells.Select(CellText.Format));
            }
        } while (_reader.NextResult());

        throw new InvalidDatasetFileException("File Excel không có dữ liệu.");
    }

    private object?[] ReadCells()
    {
        var cells = new object?[_reader.FieldCount];
        for (var i = 0; i < cells.Length; i++)
            cells[i] = _reader.GetValue(i);
        return cells;
    }
}
```

`src/ProfitBrain.Infrastructure/Datasets/Files/TabularFileReaderFactory.cs`
```csharp
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Infrastructure.Datasets.Files;

internal sealed class TabularFileReaderFactory : ITabularFileReaderFactory
{
    public ITabularFileReader Open(string path, DatasetFileFormat format) => format switch
    {
        DatasetFileFormat.Csv => new CsvTabularFileReader(path),
        DatasetFileFormat.Xlsx => new XlsxTabularFileReader(path),
        _ => throw new ArgumentOutOfRangeException(nameof(format), format, null)
    };
}
```

`src/ProfitBrain.Infrastructure/Datasets/Files/TempFile.cs`
```csharp
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Infrastructure.Datasets.Files;

/// <summary>
/// Tải blob về file tạm: ExcelDataReader cần stream seek được, và đọc từ đĩa không giữ kết nối S3 suốt lúc import.
/// Dispose sẽ xóa file.
/// </summary>
internal sealed class TempFile : IAsyncDisposable
{
    private TempFile(string path) => Path = path;

    public string Path { get; }

    public static async Task<TempFile> DownloadAsync(IBlobStorage blobs, string key, CancellationToken cancellationToken)
    {
        var file = new TempFile(System.IO.Path.Combine(System.IO.Path.GetTempPath(), $"profitbrain-{Guid.NewGuid():N}.tmp"));
        try
        {
            await using var source = await blobs.OpenReadAsync(key, cancellationToken);
            await using var target = File.Create(file.Path);
            await source.CopyToAsync(target, cancellationToken);
            return file;
        }
        catch
        {
            await file.DisposeAsync();
            throw;
        }
    }

    public ValueTask DisposeAsync()
    {
        try
        {
            File.Delete(Path);
        }
        catch (IOException)
        {
            // File tạm bị khóa hoặc đã mất: bỏ qua, hệ điều hành sẽ dọn thư mục tạm.
        }
        return ValueTask.CompletedTask;
    }
}
```
Run: `dotnet test tests/ProfitBrain.UnitTests --filter TabularReaderTests` → PASS. Nếu `CsvReader_reads_headers_rows_and_row_numbers` báo `RowNumber` sai do CsvHelper đếm khác, dùng `_csv.Parser.RawRow` (dòng cuối của bản ghi) — đã dùng; nếu `IgnoreBlankLines` làm `ReadNonBlank` sai, giữ mặc định (bỏ dòng trống) vì test chỉ kiểm tra số dòng của bản ghi cuối.

- [ ] **Step 11: Chạy toàn bộ + commit message**

Run: `dotnet build --nologo -v quiet && dotnet test --nologo` → PASS.
```
feat(backend): dataset file parsing (csv/xlsx readers, mapping suggestions, flexible dates)

- streaming readers: CsvHelper (utf-8, delimiter detection) and ExcelDataReader (first sheet with data)
- safety: magic-byte detection, zip-bomb guard, header rules, cell/row/column limits
- vietnamese-aware parsing: diacritic-insensitive header matching, flexible date formats by culture,
  vi-VN numbers with currency symbols, row mapper with capped error report

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

---

### Task 4: API dataset CRUD + danh sách trường

**Files:**
- Create: `src/ProfitBrain.Application/Datasets/DatasetFeatures.cs`, `src/ProfitBrain.Api/Endpoints/DatasetEndpoints.cs`
- Modify: `src/ProfitBrain.Api/Endpoints/ApiEndpoints.cs`, `tests/ProfitBrain.UnitTests/Support/TestApp.cs`
- Test: `tests/ProfitBrain.UnitTests/Datasets/DatasetFeatureTests.cs`, `tests/ProfitBrain.IntegrationTests/DatasetApiTests.cs`, `tests/ProfitBrain.IntegrationTests/Support/DatasetApi.cs`

**Interfaces:**
- Consumes: entity Task 1, `IEventPublisher` + `DatasetDeleted` (Task 2), `SchemaRules` (Task 3).
- Produces: `DatasetDto`, `DatasetSummaryDto`, `DatasetFieldDto`; `ListDatasetsQuery(Page, PageSize, Search)`, `CreateDatasetCommand(Name, Description)`, `GetDatasetQuery(Id)`, `DeleteDatasetCommand(Id)`, `UpdateDatasetSchemaCommand(Id, Schema)`, `ListDatasetFieldsQuery()`; route group `/api/v1/datasets`; `TestApp.Blob`, `TestApp.Events`; test helper `DatasetApi.CreateAsync(HttpClient, string name) → Guid`.

- [ ] **Step 1: TestApp có blob + publisher giả**

`tests/ProfitBrain.UnitTests/Support/TestApp.cs` — thêm property và đăng ký:
```csharp
    public IBlobStorage Blob { get; } = Substitute.For<IBlobStorage>();
    public IEventPublisher Events { get; } = Substitute.For<IEventPublisher>();
```
```csharp
        services.AddSingleton(Blob);
        services.AddSingleton(Events);
```

- [ ] **Step 2: Unit test use case (fail)**

`tests/ProfitBrain.UnitTests/Datasets/DatasetFeatureTests.cs`
```csharp
using FluentValidation;
using Microsoft.EntityFrameworkCore;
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
    public async Task Delete_is_blocked_while_worker_is_importing()
    {
        var created = await _app.SendAsync(new CreateDatasetCommand("Đang import", null));
        await _app.WithDbAsync(async db =>
        {
            var version = new DatasetVersion(Guid.NewGuid(), TestApp.TenantA, created.Id, "k", "a.csv", 1,
                DatasetFileFormat.Csv, _analystA.Id, DateTimeOffset.UtcNow);
            db.DatasetVersions.Add(version);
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

        var valid = invalid with { Columns = new Dictionary<string, string> { ["txn_date"] = "Ngày", ["revenue"] = "DT" } };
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
```
Run: `dotnet test tests/ProfitBrain.UnitTests --filter DatasetFeatureTests` → FAIL (build error).

- [ ] **Step 3: Use case**

`src/ProfitBrain.Application/Datasets/DatasetFeatures.cs`
```csharp
using FluentValidation;
using FluentValidation.Results;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Common.Models;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets;

public sealed record DatasetDto(
    Guid Id,
    string Name,
    string? Description,
    string SourceType,
    DatasetSchema? Schema,
    Guid? CurrentVersionId,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public sealed record DatasetSummaryDto(
    Guid Id,
    string Name,
    string? Description,
    Guid? CurrentVersionId,
    int? RowCount,
    DateOnly? MinDate,
    DateOnly? MaxDate,
    DateTimeOffset? LastImportedAt,
    DateTimeOffset CreatedAt);

public sealed record DatasetFieldDto(string Key, DatasetFieldType Type, bool Required, string Label);

internal static class DatasetMapping
{
    public static DatasetDto ToDto(this Dataset d) =>
        new(d.Id, d.Name, d.Description, d.SourceType, d.Schema, d.CurrentVersionId, d.CreatedAt, d.UpdatedAt);

    public static async Task<Dataset> FindDatasetAsync(this IApplicationDbContext db, Guid id, CancellationToken ct) =>
        await db.Datasets.FirstOrDefaultAsync(d => d.Id == id, ct) ?? throw new NotFoundException("dataset", id);

    public static ValidationException ToValidationException(this IEnumerable<SchemaError> errors) =>
        new(errors.Select(e => new ValidationFailure(e.Property, e.Message)));
}

public sealed record ListDatasetsQuery(int Page = 1, int PageSize = 20, string? Search = null)
    : IRequest<PagedResult<DatasetSummaryDto>>;

internal sealed class ListDatasetsValidator : AbstractValidator<ListDatasetsQuery>
{
    public ListDatasetsValidator()
    {
        this.ApplyPagingRules(x => x.Page, x => x.PageSize);
        RuleFor(x => x.Search).MaximumLength(200);
    }
}

internal sealed class ListDatasetsHandler(IApplicationDbContext db)
    : IRequestHandler<ListDatasetsQuery, PagedResult<DatasetSummaryDto>>
{
    public Task<PagedResult<DatasetSummaryDto>> Handle(ListDatasetsQuery request, CancellationToken cancellationToken)
    {
        var query = db.Datasets.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToUpper();
            query = query.Where(d => d.Name.ToUpper().Contains(term));
        }

        return (from d in query
                orderby d.UpdatedAt descending
                let v = db.DatasetVersions.FirstOrDefault(x => x.Id == d.CurrentVersionId)
                let facts = db.FactSales.Where(f => f.DatasetVersionId == d.CurrentVersionId)
                select new DatasetSummaryDto(
                    d.Id,
                    d.Name,
                    d.Description,
                    d.CurrentVersionId,
                    v != null ? v.RowCount : null,
                    facts.Min(f => (DateOnly?)f.TxnDate),
                    facts.Max(f => (DateOnly?)f.TxnDate),
                    v != null ? v.CompletedAt : null,
                    d.CreatedAt))
            .ToPagedResultAsync(request.Page, request.PageSize, cancellationToken);
    }
}

public sealed record CreateDatasetCommand(string Name, string? Description) : IRequest<DatasetDto>;

internal sealed class CreateDatasetValidator : AbstractValidator<CreateDatasetCommand>
{
    public CreateDatasetValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Tên dataset không được để trống").MaximumLength(200);
        RuleFor(x => x.Description).MaximumLength(1000);
    }
}

internal sealed class CreateDatasetHandler(IApplicationDbContext db, ICurrentUser currentUser, TimeProvider clock)
    : IRequestHandler<CreateDatasetCommand, DatasetDto>
{
    public async Task<DatasetDto> Handle(CreateDatasetCommand request, CancellationToken cancellationToken)
    {
        var name = request.Name.Trim();
        var normalized = name.ToUpper();
        if (await db.Datasets.AnyAsync(d => d.Name.ToUpper() == normalized, cancellationToken))
            throw new ConflictException("Đã có dataset tên này.");

        var dataset = new Dataset(currentUser.TenantId, name, request.Description, currentUser.UserId, clock.GetUtcNow());
        db.Datasets.Add(dataset);
        await db.SaveChangesAsync(cancellationToken);
        return dataset.ToDto();
    }
}

public sealed record GetDatasetQuery(Guid Id) : IRequest<DatasetDto>;

internal sealed class GetDatasetHandler(IApplicationDbContext db) : IRequestHandler<GetDatasetQuery, DatasetDto>
{
    public async Task<DatasetDto> Handle(GetDatasetQuery request, CancellationToken cancellationToken) =>
        (await db.FindDatasetAsync(request.Id, cancellationToken)).ToDto();
}

public sealed record DeleteDatasetCommand(Guid Id) : IRequest;

internal sealed class DeleteDatasetHandler(IApplicationDbContext db, IEventPublisher events, TimeProvider clock)
    : IRequestHandler<DeleteDatasetCommand>
{
    public async Task Handle(DeleteDatasetCommand request, CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.Id, cancellationToken);
        var busy = await db.DatasetVersions.AnyAsync(v => v.DatasetId == dataset.Id &&
            (v.Status == DatasetVersionStatus.Pending || v.Status == DatasetVersionStatus.Analyzing ||
             v.Status == DatasetVersionStatus.Importing), cancellationToken);
        if (busy)
            throw new ConflictException("Dataset đang xử lý file, vui lòng thử lại sau.");

        dataset.Delete(clock.GetUtcNow());
        await events.PublishAsync(new DatasetDeleted(dataset.TenantId, dataset.Id), cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
    }
}

public sealed record UpdateDatasetSchemaCommand(Guid Id, DatasetSchema Schema) : IRequest;

internal sealed class UpdateDatasetSchemaValidator : AbstractValidator<UpdateDatasetSchemaCommand>
{
    public UpdateDatasetSchemaValidator()
    {
        RuleFor(x => x.Schema).NotNull().WithMessage("Thiếu mapping")
            .Custom((schema, context) =>
            {
                if (schema is null) return;
                foreach (var error in SchemaRules.Validate(SchemaRules.Normalize(schema), headers: null))
                    context.AddFailure(error.Property, error.Message);
            });
    }
}

internal sealed class UpdateDatasetSchemaHandler(IApplicationDbContext db, TimeProvider clock)
    : IRequestHandler<UpdateDatasetSchemaCommand>
{
    public async Task Handle(UpdateDatasetSchemaCommand request, CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.Id, cancellationToken);
        dataset.UpdateSchema(SchemaRules.Normalize(request.Schema), clock.GetUtcNow());
        await db.SaveChangesAsync(cancellationToken);
    }
}

public sealed record ListDatasetFieldsQuery : IRequest<IReadOnlyList<DatasetFieldDto>>;

internal sealed class ListDatasetFieldsHandler : IRequestHandler<ListDatasetFieldsQuery, IReadOnlyList<DatasetFieldDto>>
{
    public Task<IReadOnlyList<DatasetFieldDto>> Handle(ListDatasetFieldsQuery request, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<DatasetFieldDto>>(
            DatasetFields.All.Select(f => new DatasetFieldDto(f.Key, f.Type, f.Required, f.Label)).ToList());
}
```
Run: `dotnet test tests/ProfitBrain.UnitTests --filter DatasetFeatureTests` → PASS. (Nếu EF InMemory không dịch được `let facts … Min`, test `Datasets_are_isolated_per_tenant` sẽ báo lỗi dịch query — khi đó thay `facts.Min(...)` bằng `db.FactSales.Where(f => f.DatasetVersionId == d.CurrentVersionId).Select(f => (DateOnly?)f.TxnDate).Min()`.)

- [ ] **Step 4: Endpoint**

`src/ProfitBrain.Api/Endpoints/DatasetEndpoints.cs`
```csharp
using MediatR;
using ProfitBrain.Api.Authorization;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Api.Endpoints;

internal sealed record CreateDatasetRequest(string Name, string? Description);

internal static class DatasetEndpoints
{
    public static void MapDatasetEndpoints(this RouteGroupBuilder api)
    {
        var datasets = api.MapGroup("/datasets").WithTags("Datasets");

        datasets.MapGet("/", ([AsParameters] ListDatasetsQuery query, ISender sender, CancellationToken ct) =>
                sender.Send(query, ct))
            .RequirePermission(Permissions.DatasetRead);

        datasets.MapGet("/fields", (ISender sender, CancellationToken ct) => sender.Send(new ListDatasetFieldsQuery(), ct))
            .WithSummary("Trường chuẩn để dựng màn hình mapping")
            .RequirePermission(Permissions.DatasetRead);

        datasets.MapPost("/", async (CreateDatasetRequest body, ISender sender, CancellationToken ct) =>
            {
                var dataset = await sender.Send(new CreateDatasetCommand(body.Name, body.Description), ct);
                return TypedResults.Created($"/api/v1/datasets/{dataset.Id}", dataset);
            })
            .RequirePermission(Permissions.DatasetWrite);

        datasets.MapGet("/{id:guid}", (Guid id, ISender sender, CancellationToken ct) => sender.Send(new GetDatasetQuery(id), ct))
            .RequirePermission(Permissions.DatasetRead);

        datasets.MapDelete("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            {
                await sender.Send(new DeleteDatasetCommand(id), ct);
                return Results.NoContent();
            })
            .WithSummary("Xóa mềm; dữ liệu và file được dọn nền")
            .RequirePermission(Permissions.DatasetWrite);

        datasets.MapPut("/{id:guid}/schema", async (Guid id, DatasetSchema body, ISender sender, CancellationToken ct) =>
            {
                await sender.Send(new UpdateDatasetSchemaCommand(id, body), ct);
                return Results.NoContent();
            })
            .WithSummary("Sửa mapping dùng cho các lần upload sau")
            .RequirePermission(Permissions.DatasetWrite);
    }
}
```
`src/ProfitBrain.Api/Endpoints/ApiEndpoints.cs` — thêm `api.MapDatasetEndpoints();`.

- [ ] **Step 5: Integration test API**

`tests/ProfitBrain.IntegrationTests/Support/DatasetApi.cs`
```csharp
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace ProfitBrain.IntegrationTests.Support;

internal static class DatasetApi
{
    public static async Task<Guid> CreateAsync(HttpClient client, string? name = null)
    {
        var response = await client.PostAsJsonAsync("/api/v1/datasets", new { name = name ?? $"ds-{Guid.NewGuid():N}" });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }
}
```

`tests/ProfitBrain.IntegrationTests/DatasetApiTests.cs`
```csharp
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class DatasetApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Admin => factory.ClientFor(ApiFactory.AdminA, ApiFactory.TenantA, SystemRoles.Admin);
    private HttpClient Viewer => factory.ClientFor(ApiFactory.ViewerA, ApiFactory.TenantA, SystemRoles.Viewer);
    private HttpClient OtherTenant => factory.ClientFor(ApiFactory.AnalystB, ApiFactory.TenantB, SystemRoles.Analyst);

    [DockerFact]
    public async Task Viewer_can_read_but_not_write()
    {
        var id = await DatasetApi.CreateAsync(Admin);

        (await Viewer.GetAsync($"/api/v1/datasets/{id}")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await Viewer.PostAsJsonAsync("/api/v1/datasets", new { name = "x" })).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await Viewer.DeleteAsync($"/api/v1/datasets/{id}")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [DockerFact]
    public async Task Other_tenant_gets_not_found()
    {
        var id = await DatasetApi.CreateAsync(Admin);

        (await OtherTenant.GetAsync($"/api/v1/datasets/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await OtherTenant.DeleteAsync($"/api/v1/datasets/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [DockerFact]
    public async Task Duplicate_name_is_conflict_problem_details()
    {
        var name = $"dup-{Guid.NewGuid():N}";
        await DatasetApi.CreateAsync(Admin, name);

        var response = await Admin.PostAsJsonAsync("/api/v1/datasets", new { name });

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
    }

    [DockerFact]
    public async Task Invalid_schema_returns_field_errors()
    {
        var id = await DatasetApi.CreateAsync(Admin);

        var response = await Admin.PutAsJsonAsync($"/api/v1/datasets/{id}/schema",
            new { culture = "vi-VN", columns = new Dictionary<string, string> { ["txn_date"] = "Ngày" } });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        problem.GetProperty("errors").TryGetProperty("columns.revenue", out _).Should().BeTrue(problem.ToString());
    }

    [DockerFact]
    public async Task Fields_endpoint_lists_standard_fields()
    {
        var fields = await Viewer.GetFromJsonAsync<JsonElement>("/api/v1/datasets/fields");

        fields.EnumerateArray().Select(f => f.GetProperty("key").GetString()).Should().Contain(["txn_date", "revenue"]);
    }
}
```
Lưu ý: `GlobalExceptionHandler` đổi tên key lỗi bằng `JsonNamingPolicy.CamelCase.ConvertName(PropertyName)` — `"columns.revenue"` giữ nguyên vì đã viết thường. Nếu test key lỗi fail, đọc body và điều chỉnh assertion theo key thực tế.

Run: `dotnet test tests/ProfitBrain.IntegrationTests --filter DatasetApiTests` → PASS.

- [ ] **Step 6: Chạy toàn bộ + commit message**

Run: `dotnet build --nologo -v quiet && dotnet test --nologo` → PASS.
```
feat(backend): dataset CRUD endpoints and standard field catalog

- create/list/get/soft-delete datasets, per-tenant unique names, summary of current version
- PUT /datasets/{id}/schema validates mapping; GET /datasets/fields for the mapping UI
- delete publishes DatasetDeleted through the outbox and is blocked while a file is processing

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

---

### Task 5: Upload + Analyze (Worker đầu tiên)

**Files:**
- Create: `src/ProfitBrain.Application/Datasets/DatasetVersionFeatures.cs`
- Modify: `src/ProfitBrain.Application/Common/Exceptions/AppExceptions.cs`, `src/ProfitBrain.Api/Middleware/GlobalExceptionHandler.cs`, `src/ProfitBrain.Api/Endpoints/DatasetEndpoints.cs`
- Create: `src/ProfitBrain.Infrastructure/Datasets/Consumers/DatasetUploadedConsumer.cs`, `src/ProfitBrain.Infrastructure/Datasets/DatasetWorkerSetup.cs`
- Modify: `src/ProfitBrain.Worker/Program.cs`, `appsettings.json`, `appsettings.Development.json` (Worker)
- Create: `tests/ProfitBrain.IntegrationTests/Support/WorkerHost.cs`, `DatasetTestFiles.cs`; Modify `ApiFactory.cs`, `DatasetApi.cs`
- Test: `tests/ProfitBrain.UnitTests/Datasets/UploadTests.cs`, `tests/ProfitBrain.IntegrationTests/DatasetImportTests.cs`

**Interfaces:**
- Consumes: Task 1–4.
- Produces: `UploadDatasetFileCommand(Guid DatasetId, string FileName, long Length, Stream Content) → UploadAcceptedDto(Guid VersionId)`; `ListDatasetVersionsQuery(DatasetId, Page, PageSize)`, `GetDatasetVersionQuery(DatasetId, VersionId) → DatasetVersionDto`; `PayloadTooLargeException`; `AddDatasetWorker(IServiceCollection, IConfiguration)`; `DatasetUploadedConsumer`; test: `WorkerHost.StartAsync(IReadOnlyDictionary<string,string?>)`, `ApiFactory` tự khởi động Worker, `DatasetTestFiles.Csv(params string[] lines)`, `DatasetTestFiles.Xlsx(Action<IXLWorksheet>)`, `DatasetApi.UploadAsync(client, datasetId, bytes, fileName) → HttpResponseMessage`, `DatasetApi.WaitForVersionAsync(client, datasetId, versionId, params string[] statuses) → JsonElement`.

- [ ] **Step 1: Exception 413**

`AppExceptions.cs` thêm:
```csharp
public sealed class PayloadTooLargeException(string message) : Exception(message);
```
`GlobalExceptionHandler` thêm case trước `_`:
```csharp
            PayloadTooLargeException => (StatusCodes.Status413PayloadTooLarge, "payload-too-large", exception.Message),
```

- [ ] **Step 2: Unit test upload (fail)**

`tests/ProfitBrain.UnitTests/Datasets/UploadTests.cs`
```csharp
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

    private static UploadDatasetFileCommand Csv(Guid datasetId, string content = "Ngày,Doanh thu\n05/03/2026,10\n")
    {
        var bytes = Encoding.UTF8.GetBytes(content);
        return new UploadDatasetFileCommand(datasetId, "../../etc/sales.csv", bytes.Length, new MemoryStream(bytes));
    }

    [Fact]
    public async Task Upload_stores_blob_creates_pending_version_and_publishes()
    {
        var accepted = await _app.SendAsync(Csv(_datasetId));

        var key = DatasetBlobKeys.Version(TestApp.TenantA, _datasetId, accepted.VersionId, DatasetFileFormat.Csv);
        await _app.Blob.Received(1).UploadAsync(key, Arg.Any<Stream>(), "text/csv", Arg.Any<CancellationToken>());
        await _app.Events.Received(1).PublishAsync(new DatasetUploaded(TestApp.TenantA, _datasetId, accepted.VersionId),
            Arg.Any<CancellationToken>());
        var version = await _app.WithDbAsync(db => db.DatasetVersions.SingleAsync());
        version.Status.Should().Be(DatasetVersionStatus.Pending);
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
}
```
Run → FAIL (build error).

- [ ] **Step 3: Use case upload + đọc version**

`src/ProfitBrain.Application/Datasets/DatasetVersionFeatures.cs`
```csharp
using FluentValidation;
using FluentValidation.Results;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Common.Models;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets;

public sealed record UploadAcceptedDto(Guid VersionId);

public sealed record DatasetVersionSummaryDto(
    Guid Id,
    DatasetVersionStatus Status,
    string OriginalFileName,
    long FileSize,
    DatasetFileFormat Format,
    int? RowCount,
    bool IsCurrent,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt);

public sealed record DatasetVersionDto(
    Guid Id,
    Guid DatasetId,
    DatasetVersionStatus Status,
    string OriginalFileName,
    long FileSize,
    DatasetFileFormat Format,
    int? RowCount,
    bool IsCurrent,
    ImportErrorReport? ErrorReport,
    DetectedColumns? DetectedColumns,
    DatasetSchema? Mapping,
    DateTimeOffset CreatedAt,
    DateTimeOffset? StartedAt,
    DateTimeOffset? CompletedAt);

/// <param name="Content">Stream seek được (ASP.NET đệm file upload ra đĩa).</param>
public sealed record UploadDatasetFileCommand(Guid DatasetId, string FileName, long Length, Stream Content)
    : IRequest<UploadAcceptedDto>;

internal sealed class UploadDatasetFileValidator : AbstractValidator<UploadDatasetFileCommand>
{
    public UploadDatasetFileValidator()
    {
        RuleFor(x => x.FileName).NotEmpty().MaximumLength(255).OverridePropertyName("file");
        RuleFor(x => x.Length).GreaterThan(0).WithMessage("File rỗng").OverridePropertyName("file");
    }
}

internal sealed class UploadDatasetFileHandler(
    IApplicationDbContext db,
    ICurrentUser currentUser,
    IBlobStorage blobs,
    IEventPublisher events,
    TimeProvider clock) : IRequestHandler<UploadDatasetFileCommand, UploadAcceptedDto>
{
    public const string SupersededMessage = "Bị thay thế bởi lần upload mới.";

    public async Task<UploadAcceptedDto> Handle(UploadDatasetFileCommand request, CancellationToken cancellationToken)
    {
        if (request.Length > DatasetLimits.MaxFileBytes)
            throw new PayloadTooLargeException($"File vượt quá {DatasetLimits.MaxFileBytes / 1024 / 1024} MB.");

        var dataset = await db.FindDatasetAsync(request.DatasetId, cancellationToken);
        var open = await db.DatasetVersions
            .Where(v => v.DatasetId == dataset.Id && v.Status != DatasetVersionStatus.Ready &&
                        v.Status != DatasetVersionStatus.Failed)
            .ToListAsync(cancellationToken);
        if (open.Any(v => v.IsBusy))
            throw new ConflictException("Dataset đang xử lý một file khác, vui lòng thử lại sau.");

        var format = await DetectFormatAsync(request, cancellationToken);
        var now = clock.GetUtcNow();
        var versionId = Guid.NewGuid();
        var key = DatasetBlobKeys.Version(currentUser.TenantId, dataset.Id, versionId, format);

        await blobs.UploadAsync(key, request.Content, DatasetBlobKeys.ContentType(format), cancellationToken);
        try
        {
            foreach (var awaiting in open)
                awaiting.MarkFailed(ImportErrorReport.FileError(SupersededMessage), now);

            db.DatasetVersions.Add(new DatasetVersion(versionId, currentUser.TenantId, dataset.Id, key,
                Path.GetFileName(request.FileName), request.Length, format, currentUser.UserId, now));
            await events.PublishAsync(new DatasetUploaded(currentUser.TenantId, dataset.Id, versionId), cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            await blobs.DeleteAsync(key, CancellationToken.None);
            throw;
        }

        return new UploadAcceptedDto(versionId);
    }

    private static async Task<DatasetFileFormat> DetectFormatAsync(UploadDatasetFileCommand request, CancellationToken ct)
    {
        if (!request.Content.CanSeek)
            throw new InvalidOperationException("Stream upload phải seek được.");

        var head = new byte[FileSignature.HeadLength];
        var read = await request.Content.ReadAtLeastAsync(head, head.Length, throwOnEndOfStream: false, ct);
        request.Content.Position = 0;

        return FileSignature.Detect(request.FileName, head.AsSpan(0, read))
               ?? throw new ValidationException([new ValidationFailure("file",
                   "Chỉ nhận file .xlsx hoặc .csv mã hóa UTF-8.")]);
    }
}

public sealed record ListDatasetVersionsQuery(Guid DatasetId, int Page = 1, int PageSize = 20)
    : IRequest<PagedResult<DatasetVersionSummaryDto>>;

internal sealed class ListDatasetVersionsValidator : AbstractValidator<ListDatasetVersionsQuery>
{
    public ListDatasetVersionsValidator() => this.ApplyPagingRules(x => x.Page, x => x.PageSize);
}

internal sealed class ListDatasetVersionsHandler(IApplicationDbContext db)
    : IRequestHandler<ListDatasetVersionsQuery, PagedResult<DatasetVersionSummaryDto>>
{
    public async Task<PagedResult<DatasetVersionSummaryDto>> Handle(ListDatasetVersionsQuery request,
        CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.DatasetId, cancellationToken);
        return await db.DatasetVersions.AsNoTracking()
            .Where(v => v.DatasetId == dataset.Id)
            .OrderByDescending(v => v.CreatedAt)
            .Select(v => new DatasetVersionSummaryDto(v.Id, v.Status, v.OriginalFileName, v.FileSize, v.Format, v.RowCount,
                v.Id == dataset.CurrentVersionId, v.CreatedAt, v.CompletedAt))
            .ToPagedResultAsync(request.Page, request.PageSize, cancellationToken);
    }
}

public sealed record GetDatasetVersionQuery(Guid DatasetId, Guid VersionId) : IRequest<DatasetVersionDto>;

internal sealed class GetDatasetVersionHandler(IApplicationDbContext db)
    : IRequestHandler<GetDatasetVersionQuery, DatasetVersionDto>
{
    public async Task<DatasetVersionDto> Handle(GetDatasetVersionQuery request, CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.DatasetId, cancellationToken);
        var v = await db.DatasetVersions.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Id == request.VersionId && x.DatasetId == dataset.Id, cancellationToken)
                ?? throw new NotFoundException("version", request.VersionId);
        return new DatasetVersionDto(v.Id, v.DatasetId, v.Status, v.OriginalFileName, v.FileSize, v.Format, v.RowCount,
            v.Id == dataset.CurrentVersionId, v.ErrorReport, v.DetectedColumns, v.Mapping, v.CreatedAt, v.StartedAt,
            v.CompletedAt);
    }
}
```
Run: `dotnet test tests/ProfitBrain.UnitTests --filter UploadTests` → PASS.

- [ ] **Step 4: Endpoint upload + version**

`DatasetEndpoints.cs` — thêm `using Microsoft.AspNetCore.Mvc;` và trong `MapDatasetEndpoints`:
```csharp
        datasets.MapPost("/{id:guid}/uploads", async (Guid id, IFormFile file, ISender sender, CancellationToken ct) =>
            {
                await using var stream = file.OpenReadStream();
                var accepted = await sender.Send(new UploadDatasetFileCommand(id, file.FileName, file.Length, stream), ct);
                return TypedResults.Accepted($"/api/v1/datasets/{id}/versions/{accepted.VersionId}", accepted);
            })
            .WithSummary("Upload file .csv/.xlsx (≤ 50MB); xử lý nền, theo dõi qua GET version")
            .RequirePermission(Permissions.DatasetWrite)
            .DisableAntiforgery() // API dùng Bearer token, không dùng cookie → không cần antiforgery
            // Kestrel mặc định chặn body > 30MB; nâng riêng cho route này. Form limit lớn hơn để handler trả 413 rõ ràng.
            .WithMetadata(new RequestSizeLimitAttribute(DatasetLimits.MaxFileBytes + 1024 * 1024))
            .WithFormOptions(multipartBodyLengthLimit: DatasetLimits.MaxFileBytes + 10 * 1024 * 1024);

        datasets.MapGet("/{id:guid}/versions", (Guid id, int? page, int? pageSize, ISender sender, CancellationToken ct) =>
                sender.Send(new ListDatasetVersionsQuery(id, page ?? 1, pageSize ?? 20), ct))
            .RequirePermission(Permissions.DatasetRead);

        datasets.MapGet("/{id:guid}/versions/{versionId:guid}", (Guid id, Guid versionId, ISender sender, CancellationToken ct) =>
                sender.Send(new GetDatasetVersionQuery(id, versionId), ct))
            .WithSummary("Trạng thái xử lý, lỗi validate, cột phát hiện và mapping gợi ý")
            .RequirePermission(Permissions.DatasetRead);
```

- [ ] **Step 5: Consumer phân tích file**

`src/ProfitBrain.Infrastructure/Datasets/Consumers/DatasetUploadedConsumer.cs`
```csharp
using MassTransit;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Infrastructure.Datasets.Files;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Datasets.Consumers;

/// <summary>
/// Đọc tiêu đề + 20 dòng mẫu, gợi ý mapping. Nếu mapping đã lưu của dataset khớp tiêu đề thì chuyển thẳng sang import.
/// Chạy trong transaction của outbox: đổi trạng thái và publish message được commit cùng nhau.
/// </summary>
internal sealed class DatasetUploadedConsumer(
    AppDbContext db,
    IBlobStorage blobs,
    ITabularFileReaderFactory readers,
    TimeProvider clock,
    ILogger<DatasetUploadedConsumer> logger) : IConsumer<DatasetUploaded>
{
    public async Task Consume(ConsumeContext<DatasetUploaded> context)
    {
        // Retry dùng lại scope → xóa entity đã sửa ở lần thử trước để đọc lại trạng thái thật trong DB.
        db.ChangeTracker.Clear();
        var message = context.Message;
        var ct = context.CancellationToken;

        var version = await db.DatasetVersions.FirstOrDefaultAsync(v => v.Id == message.VersionId, ct);
        if (version is not { Status: DatasetVersionStatus.Pending })
        {
            logger.LogInformation("Bỏ qua phân tích version {VersionId}: trạng thái {Status}", message.VersionId, version?.Status);
            return;
        }

        var now = clock.GetUtcNow();
        var dataset = await db.Datasets.FirstOrDefaultAsync(d => d.Id == message.DatasetId, ct);
        if (dataset is null)
        {
            version.MarkFailed(ImportErrorReport.FileError("Dataset đã bị xóa."), now);
            await db.SaveChangesAsync(ct);
            return;
        }

        version.StartAnalysis(now);
        try
        {
            await using var file = await TempFile.DownloadAsync(blobs, version.FilePath, ct);
            using var reader = readers.Open(file.Path, version.Format);

            var samples = new List<IReadOnlyList<object?>>();
            while (samples.Count < DatasetLimits.SampleRows && reader.Read())
            {
                if (!RowMapper.IsBlank(reader.Current))
                    samples.Add(reader.Current.ToArray());
            }

            var detected = DatasetAnalysis.Build(reader.Headers, samples,
                dataset.Schema?.Culture ?? DatasetSchema.DefaultCulture);
            var autoMapping = dataset.Schema is { } saved && SchemaRules.Validate(saved, reader.Headers).Count == 0
                ? saved
                : null;
            version.CompleteAnalysis(detected, autoMapping);

            if (autoMapping is not null)
                await context.Publish(new DatasetImportRequested(message.TenantId, message.DatasetId, message.VersionId), ct);
        }
        catch (InvalidDatasetFileException e)
        {
            version.MarkFailed(ImportErrorReport.FileError(e.Message), now);
        }

        await db.SaveChangesAsync(ct);
    }
}
```

`src/ProfitBrain.Infrastructure/Datasets/DatasetWorkerSetup.cs`
```csharp
using MassTransit;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Infrastructure.Datasets.Consumers;
using ProfitBrain.Infrastructure.Datasets.Files;
using ProfitBrain.Infrastructure.Messaging;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.Infrastructure.Datasets;

public static class DatasetWorkerSetup
{
    /// <summary>Service của Worker xử lý dataset: tenant theo message, reader file, consumer.</summary>
    public static IServiceCollection AddDatasetWorker(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<MessageTenantContext>();
        services.AddScoped<ITenantContext>(sp => sp.GetRequiredService<MessageTenantContext>());
        services.AddSingleton<ITabularFileReaderFactory, TabularFileReaderFactory>();

        services.AddMessaging(configuration, x =>
        {
            x.AddConsumer<DatasetUploadedConsumer>();
        });
        return services;
    }
}
```

`src/ProfitBrain.Worker/Program.cs` — thay phần đăng ký:
```csharp
using ProfitBrain.Infrastructure;
using ProfitBrain.Infrastructure.Configuration;
using ProfitBrain.Infrastructure.Datasets;
using ProfitBrain.Infrastructure.Storage;
using Serilog;

DotEnv.LoadForDevelopment(); // secret dev nằm trong backend/.env, không nằm trong appsettings
var builder = Host.CreateApplicationBuilder(args);

builder.Services.AddSerilog((services, logger) => logger
    .ReadFrom.Configuration(builder.Configuration)
    .ReadFrom.Services(services)
    .Enrich.FromLogContext()
    .Enrich.WithProperty("Application", "ProfitBrain.Worker"));

// Mỗi message mang TenantId; consumer chạy trong scope có tenant đó (query filter + RLS).
builder.Services
    .AddInfrastructure(builder.Configuration)
    .AddBlobStorage(builder.Configuration)
    .AddDatasetWorker(builder.Configuration);

var host = builder.Build();
host.Run();
```
Worker `appsettings.json` thêm `"RabbitMq": { "Host": "" }, "Storage": { "ServiceUrl": "", "Bucket": "profitbrain-datasets" }`; `appsettings.Development.json` thêm `"RabbitMq": { "Host": "localhost" }, "Storage": { "ServiceUrl": "http://localhost:9000", "EnsureBucket": true }`.

- [ ] **Step 6: Test support — Worker host thật trong integration test**

`tests/ProfitBrain.IntegrationTests/Support/WorkerHost.cs`
```csharp
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ProfitBrain.Infrastructure;
using ProfitBrain.Infrastructure.Datasets;
using ProfitBrain.Infrastructure.Storage;

namespace ProfitBrain.IntegrationTests.Support;

/// <summary>Worker thật (cùng cách đăng ký với ProfitBrain.Worker) chạy cạnh API trong test.</summary>
public sealed class WorkerHost(IHost host) : IAsyncDisposable
{
    public IServiceProvider Services => host.Services;

    public static async Task<WorkerHost> StartAsync(IReadOnlyDictionary<string, string?> settings)
    {
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings { EnvironmentName = "Testing" });
        builder.Configuration.AddInMemoryCollection(settings);
        builder.Services
            .AddInfrastructure(builder.Configuration)
            .AddBlobStorage(builder.Configuration)
            .AddDatasetWorker(builder.Configuration);
        var host = builder.Build();
        await host.StartAsync();
        return new WorkerHost(host);
    }

    public async ValueTask DisposeAsync()
    {
        await host.StopAsync();
        host.Dispose();
    }
}
```
`ApiFactory`: thêm `public WorkerHost Worker { get; private set; } = null!;`; cuối `InitializeAsync` (sau seed): `Worker = await WorkerHost.StartAsync(Settings);`. Bucket được tạo bởi `BucketInitializer` của Worker (EnsureBucket=true) — API host khởi động lazy, nên Worker phải tạo trước. Trong `DisposeAsync`: `if (Worker is not null) await Worker.DisposeAsync();` trước khi dispose container.

`tests/ProfitBrain.IntegrationTests/Support/DatasetTestFiles.cs`
```csharp
using System.Text;
using ClosedXML.Excel;

namespace ProfitBrain.IntegrationTests.Support;

internal static class DatasetTestFiles
{
    public const string Header = "Ngày,Mã SP,Tên sản phẩm,Khu vực,Số lượng,Doanh thu,Giá vốn,Ghi chú";

    public static byte[] Csv(params string[] lines) => Encoding.UTF8.GetBytes(string.Join('\n', lines) + "\n");

    public static byte[] SalesCsv() => Csv(Header,
        "05/03/2026,SP01,Áo thun,Hà Nội,2,\"1.234.567,5\",800.000,Khách quen",
        "06/03/2026,SP02,Quần jean,HCM,1,500.000,300.000,",
        "07/03/2026,SP01,Áo thun,Đà Nẵng,3,\"750.000\",450.000,Khuyến mãi");

    public static byte[] Xlsx(Action<IXLWorksheet> fill)
    {
        using var workbook = new XLWorkbook();
        fill(workbook.AddWorksheet("Doanh số"));
        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return stream.ToArray();
    }
}
```

`DatasetApi.cs` — thêm:
```csharp
    public static Task<HttpResponseMessage> UploadAsync(HttpClient client, Guid datasetId, byte[] content, string fileName)
    {
        var form = new MultipartFormDataContent { { new ByteArrayContent(content), "file", fileName } };
        return client.PostAsync($"/api/v1/datasets/{datasetId}/uploads", form);
    }

    public static async Task<Guid> UploadOkAsync(HttpClient client, Guid datasetId, byte[] content, string fileName = "sales.csv")
    {
        var response = await UploadAsync(client, datasetId, content, fileName);
        response.StatusCode.Should().Be(HttpStatusCode.Accepted, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("versionId").GetGuid();
    }

    /// <summary>Chờ Worker đưa version tới một trong các trạng thái (tối đa 30 giây).</summary>
    public static async Task<JsonElement> WaitForVersionAsync(HttpClient client, Guid datasetId, Guid versionId,
        params string[] statuses)
    {
        JsonElement version = default;
        for (var i = 0; i < 150; i++)
        {
            version = await client.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{datasetId}/versions/{versionId}");
            if (statuses.Contains(version.GetProperty("status").GetString()))
                return version;
            await Task.Delay(200);
        }
        throw new TimeoutException($"Version {versionId} không tới {string.Join('/', statuses)}: {version}");
    }
```

- [ ] **Step 7: Integration test upload + analyze**

`tests/ProfitBrain.IntegrationTests/DatasetImportTests.cs`
```csharp
using System.Net;
using System.Text.Json;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

/// <summary>Luồng upload → Worker phân tích → mapping → import trên Postgres + RabbitMQ + MinIO thật.</summary>
public partial class DatasetImportTests(ApiFactory factory) : IClassFixture<ApiFactory>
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
        columns.TryGetProperty("ghi_chu", out _).Should().BeFalse();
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
}
```
Run: `dotnet test tests/ProfitBrain.IntegrationTests --filter DatasetImportTests` → PASS. Nếu message không được xử lý: kiểm tra log Worker (thêm `builder.Logging.AddConsole()` trong `WorkerHost` khi debug), đặc biệt lỗi RLS (không thấy version do `app.tenant_id` chưa đặt) → xác nhận `TenantConsumeFilter` chạy và gọi `ApplyAsync`.

- [ ] **Step 8: Chạy toàn bộ**

Run: `dotnet build --nologo -v quiet && dotnet test --nologo` → PASS.

- [ ] **Step 9: Kiểm tra tay giới hạn Kestrel (Review Focus #1)**

`docker compose up -d`, chạy `.\run-dev.ps1 -Worker`. Lấy token admin (luồng PKCE như Sprint 1, hoặc Swagger UI). Tạo dataset rồi:
```bash
head -c 41943040 /dev/zero | tr '\0' 'a' > /tmp/big40.csv   # 40MB text hợp lệ
curl -sk -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $AT" -F "file=@/tmp/big40.csv" https://localhost:5002/api/v1/datasets/$DS/uploads   # 202
head -c 53477376 /dev/zero | tr '\0' 'a' > /tmp/big51.csv
curl -sk -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $AT" -F "file=@/tmp/big51.csv" https://localhost:5002/api/v1/datasets/$DS/uploads   # 413
```
Nếu 40MB bị 413: `RequestSizeLimitAttribute` chưa được áp cho minimal API → thay bằng filter đặt `IHttpMaxRequestBodySizeFeature.MaxRequestBodySize` trong endpoint filter (`.AddEndpointFilter`) trước khi đọc form, rồi đo lại.

- [ ] **Step 10: Commit message**

```
feat(backend): dataset upload and worker analysis with mapping suggestions

- POST /datasets/{id}/uploads streams the file to blob storage, creates a Pending version and
  publishes DatasetUploaded in one outbox transaction (202 + Location); 413/400/409 guards
- worker: DatasetUploadedConsumer reads headers and 20 sample rows, suggests mapping and date format,
  auto-imports when the saved mapping matches; a new upload supersedes a version awaiting mapping
- GET /datasets/{id}/versions[/{versionId}] for status polling
- tests start a real worker host next to the API

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

---

### Task 6: Xác nhận mapping, import, preview, lỗi hệ thống

**Files:**
- Create: `src/ProfitBrain.Application/Datasets/DatasetPreviewFeature.cs`
- Modify: `src/ProfitBrain.Application/Datasets/DatasetVersionFeatures.cs` (+ ConfirmMapping)
- Create: `src/ProfitBrain.Infrastructure/Datasets/FactSalesBulkWriter.cs`, `Consumers/DatasetImportRequestedConsumer.cs`, `Consumers/DatasetFaultConsumer.cs`
- Modify: `DatasetWorkerSetup.cs`, `DatasetEndpoints.cs`
- Test: `tests/ProfitBrain.UnitTests/Datasets/ConfirmMappingTests.cs`, `tests/ProfitBrain.IntegrationTests/DatasetImportTests.cs` (thêm test)

**Interfaces:**
- Consumes: Task 1–5.
- Produces: `ConfirmMappingCommand(Guid DatasetId, Guid VersionId, DatasetSchema Mapping)`; `GetDatasetPreviewQuery(Guid DatasetId, int Limit = 100) → DatasetPreviewDto(Guid? VersionId, IReadOnlyList<FactRowDto> Rows)`; `FactSalesBulkWriter.WriteAsync(Guid tenantId, Guid versionId, ITabularFileReader reader, DatasetSchema mapping, CancellationToken) → ImportOutcome(int RowCount, ImportErrorReport? Report)`; `DatasetFaultConsumer.SystemErrorMessage`.

- [ ] **Step 1: Unit test xác nhận mapping (fail)**

`tests/ProfitBrain.UnitTests/Datasets/ConfirmMappingTests.cs`
```csharp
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
}
```
Run → FAIL.

- [ ] **Step 2: Use case xác nhận mapping + preview**

Thêm vào cuối `DatasetVersionFeatures.cs`:
```csharp
public sealed record ConfirmMappingCommand(Guid DatasetId, Guid VersionId, DatasetSchema Mapping) : IRequest;

internal sealed class ConfirmMappingValidator : AbstractValidator<ConfirmMappingCommand>
{
    public ConfirmMappingValidator() => RuleFor(x => x.Mapping).NotNull().WithMessage("Thiếu mapping");
}

internal sealed class ConfirmMappingHandler(IApplicationDbContext db, IEventPublisher events, TimeProvider clock)
    : IRequestHandler<ConfirmMappingCommand>
{
    public async Task Handle(ConfirmMappingCommand request, CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.DatasetId, cancellationToken);
        var version = await db.DatasetVersions
                          .FirstOrDefaultAsync(v => v.Id == request.VersionId && v.DatasetId == dataset.Id, cancellationToken)
                      ?? throw new NotFoundException("version", request.VersionId);
        if (version.Status != DatasetVersionStatus.AwaitingMapping)
            throw new ConflictException($"Version đang ở trạng thái {version.Status}, không thể xác nhận mapping.");

        var mapping = SchemaRules.Normalize(request.Mapping);
        var errors = SchemaRules.Validate(mapping, version.DetectedColumns!.Headers);
        if (errors.Count > 0)
            throw errors.ToValidationException();

        dataset.UpdateSchema(mapping, clock.GetUtcNow());
        version.ConfirmMapping(mapping);
        await events.PublishAsync(new DatasetImportRequested(dataset.TenantId, dataset.Id, version.Id), cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
    }
}
```

`src/ProfitBrain.Application/Datasets/DatasetPreviewFeature.cs`
```csharp
using System.Text.Json;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;

namespace ProfitBrain.Application.Datasets;

public sealed record FactRowDto(
    DateOnly TxnDate,
    decimal Revenue,
    string? ProductCode,
    string? ProductName,
    string? Category,
    string? Region,
    string? Channel,
    string? CustomerSegment,
    decimal? Quantity,
    decimal? Cost,
    decimal? Discount,
    IReadOnlyDictionary<string, string?>? Extra);

public sealed record DatasetPreviewDto(Guid? VersionId, IReadOnlyList<FactRowDto> Rows);

public sealed record GetDatasetPreviewQuery(Guid DatasetId, int Limit = 100) : IRequest<DatasetPreviewDto>;

internal sealed class GetDatasetPreviewValidator : AbstractValidator<GetDatasetPreviewQuery>
{
    public GetDatasetPreviewValidator() => RuleFor(x => x.Limit).InclusiveBetween(1, 100).OverridePropertyName("limit");
}

internal sealed class GetDatasetPreviewHandler(IApplicationDbContext db) : IRequestHandler<GetDatasetPreviewQuery, DatasetPreviewDto>
{
    public async Task<DatasetPreviewDto> Handle(GetDatasetPreviewQuery request, CancellationToken cancellationToken)
    {
        var dataset = await db.FindDatasetAsync(request.DatasetId, cancellationToken);
        if (dataset.CurrentVersionId is not { } versionId)
            return new DatasetPreviewDto(null, []);

        var rows = await db.FactSales.AsNoTracking()
            .Where(f => f.DatasetVersionId == versionId)
            .OrderBy(f => f.TxnDate).ThenBy(f => f.Id)
            .Take(request.Limit)
            .ToListAsync(cancellationToken);

        return new DatasetPreviewDto(versionId, rows.Select(f => new FactRowDto(f.TxnDate, f.Revenue, f.ProductCode,
                f.ProductName, f.Category, f.Region, f.Channel, f.CustomerSegment, f.Quantity, f.Cost, f.Discount,
                f.Extra is null ? null : JsonSerializer.Deserialize<Dictionary<string, string?>>(f.Extra)))
            .ToList());
    }
}
```
Run: `dotnet test tests/ProfitBrain.UnitTests --filter ConfirmMappingTests` → PASS.

- [ ] **Step 3: Endpoint mapping + preview**

`DatasetEndpoints.cs` thêm:
```csharp
        datasets.MapPost("/{id:guid}/versions/{versionId:guid}/mapping",
                async (Guid id, Guid versionId, DatasetSchema body, ISender sender, CancellationToken ct) =>
                {
                    await sender.Send(new ConfirmMappingCommand(id, versionId, body), ct);
                    return TypedResults.Accepted($"/api/v1/datasets/{id}/versions/{versionId}");
                })
            .WithSummary("Xác nhận mapping cho version đang chờ → import nền")
            .RequirePermission(Permissions.DatasetWrite);

        datasets.MapGet("/{id:guid}/preview", (Guid id, int? limit, ISender sender, CancellationToken ct) =>
                sender.Send(new GetDatasetPreviewQuery(id, limit ?? 100), ct))
            .WithSummary("Tối đa 100 dòng đã chuẩn hóa của version hiện hành")
            .RequirePermission(Permissions.DatasetRead);
```

- [ ] **Step 4: Bulk writer (COPY vào bảng tạm → INSERT)**

`src/ProfitBrain.Infrastructure/Datasets/FactSalesBulkWriter.cs`
```csharp
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Datasets;

internal sealed record ImportOutcome(int RowCount, ImportErrorReport? Report)
{
    public static ImportOutcome Failed(ImportErrorReport report) => new(0, report);
}

/// <summary>
/// Ghi dòng hợp lệ vào fact_sales trong transaction hiện tại của DbContext.
/// Postgres không cho COPY FROM vào bảng có RLS → COPY vào bảng tạm (không RLS) rồi INSERT … SELECT
/// (INSERT vẫn bị kiểm tra WITH CHECK của policy tenant).
/// </summary>
internal sealed class FactSalesBulkWriter(AppDbContext db)
{
    private const string Columns = "tenant_id, dataset_version_id, txn_date, product_code, product_name, category, " +
                                   "region, channel, customer_segment, quantity, revenue, cost, discount, extra";

    public async Task<ImportOutcome> WriteAsync(Guid tenantId, Guid versionId, ITabularFileReader reader,
        DatasetSchema mapping, CancellationToken ct)
    {
        var connection = (NpgsqlConnection)db.Database.GetDbConnection();
        await ExecuteAsync(connection, """
            CREATE TEMP TABLE fact_sales_import (
                tenant_id uuid, dataset_version_id uuid, txn_date date,
                product_code varchar(500), product_name varchar(500), category varchar(500),
                region varchar(500), channel varchar(500), customer_segment varchar(500),
                quantity numeric(18,4), revenue numeric(18,2), cost numeric(18,2), discount numeric(18,2),
                extra jsonb) ON COMMIT DROP
            """, ct);

        var mapper = new RowMapper(reader.Headers, mapping);
        var errors = new ImportErrorCollector();
        var rows = 0;

        // Không gọi CompleteAsync → Npgsql hủy COPY khi dispose; caller rollback về savepoint.
        await using (var importer = await connection.BeginBinaryImportAsync(
                         $"COPY fact_sales_import ({Columns}) FROM STDIN (FORMAT BINARY)", ct))
        {
            while (reader.Read())
            {
                if (RowMapper.IsBlank(reader.Current))
                    continue;
                if (++rows > DatasetLimits.MaxRows)
                    return ImportOutcome.Failed(ImportErrorReport.FileError(
                        $"File vượt quá {DatasetLimits.MaxRows:N0} dòng dữ liệu."));

                var row = mapper.Map(reader.Current, reader.RowNumber, errors);
                if (row is null || errors.HasErrors)
                    continue; // đã có lỗi: chỉ tiếp tục kiểm tra để báo đủ lỗi, không ghi nữa

                await importer.StartRowAsync(ct);
                await importer.WriteAsync(tenantId, NpgsqlDbType.Uuid, ct);
                await importer.WriteAsync(versionId, NpgsqlDbType.Uuid, ct);
                await importer.WriteAsync(row.TxnDate, NpgsqlDbType.Date, ct);
                await WriteTextAsync(importer, row.ProductCode, ct);
                await WriteTextAsync(importer, row.ProductName, ct);
                await WriteTextAsync(importer, row.Category, ct);
                await WriteTextAsync(importer, row.Region, ct);
                await WriteTextAsync(importer, row.Channel, ct);
                await WriteTextAsync(importer, row.CustomerSegment, ct);
                await WriteNumericAsync(importer, row.Quantity, ct);
                await importer.WriteAsync(row.Revenue, NpgsqlDbType.Numeric, ct);
                await WriteNumericAsync(importer, row.Cost, ct);
                await WriteNumericAsync(importer, row.Discount, ct);
                if (row.Extra is null)
                    await importer.WriteNullAsync(ct);
                else
                    await importer.WriteAsync(JsonSerializer.Serialize(row.Extra), NpgsqlDbType.Jsonb, ct);
            }

            if (errors.HasErrors)
                return ImportOutcome.Failed(errors.ToReport());
            if (rows == 0)
                return ImportOutcome.Failed(ImportErrorReport.FileError("File không có dòng dữ liệu nào."));

            await importer.CompleteAsync(ct);
        }

        await ExecuteAsync(connection, $"INSERT INTO fact_sales ({Columns}) SELECT {Columns} FROM fact_sales_import", ct);
        await ExecuteAsync(connection, "DROP TABLE fact_sales_import", ct);
        return new ImportOutcome(rows, null);
    }

    private static Task WriteTextAsync(NpgsqlBinaryImporter importer, string? value, CancellationToken ct) =>
        value is null ? importer.WriteNullAsync(ct) : importer.WriteAsync(value, NpgsqlDbType.Varchar, ct);

    private static Task WriteNumericAsync(NpgsqlBinaryImporter importer, decimal? value, CancellationToken ct) =>
        value is null ? importer.WriteNullAsync(ct) : importer.WriteAsync(value.Value, NpgsqlDbType.Numeric, ct);

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(ct);
    }
}
```

- [ ] **Step 5: Consumer import + fault consumer**

`src/ProfitBrain.Infrastructure/Datasets/Consumers/DatasetImportRequestedConsumer.cs`
```csharp
using MassTransit;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Application.Datasets.Parsing;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Infrastructure.Datasets.Files;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Datasets.Consumers;

/// <summary>
/// Import toàn bộ file theo mapping_json. Chạy trong transaction của outbox: dữ liệu mới, trạng thái Ready,
/// current_version_id, dọn version cũ và DatasetVersionReady được commit cùng nhau. File có lỗi → rollback về savepoint,
/// chỉ lưu trạng thái Failed + báo cáo lỗi.
/// </summary>
internal sealed class DatasetImportRequestedConsumer(
    AppDbContext db,
    IBlobStorage blobs,
    ITabularFileReaderFactory readers,
    FactSalesBulkWriter writer,
    TimeProvider clock,
    ILogger<DatasetImportRequestedConsumer> logger) : IConsumer<DatasetImportRequested>
{
    private const string Savepoint = "import";

    public async Task Consume(ConsumeContext<DatasetImportRequested> context)
    {
        db.ChangeTracker.Clear();
        var message = context.Message;
        var ct = context.CancellationToken;

        var version = await db.DatasetVersions.FirstOrDefaultAsync(v => v.Id == message.VersionId, ct);
        if (version is not { Status: DatasetVersionStatus.Importing, Mapping: not null })
        {
            logger.LogInformation("Bỏ qua import version {VersionId}: trạng thái {Status}", message.VersionId, version?.Status);
            return;
        }

        var dataset = await db.Datasets.FirstOrDefaultAsync(d => d.Id == message.DatasetId, ct);
        if (dataset is null)
        {
            version.MarkFailed(ImportErrorReport.FileError("Dataset đã bị xóa."), clock.GetUtcNow());
            await db.SaveChangesAsync(ct);
            return;
        }

        var transaction = db.Database.CurrentTransaction
            ?? throw new InvalidOperationException("Consumer import phải chạy trong transaction của EF Outbox.");
        await transaction.CreateSavepointAsync(Savepoint, ct);

        ImportOutcome outcome;
        try
        {
            await using var file = await TempFile.DownloadAsync(blobs, version.FilePath, ct);
            using var reader = readers.Open(file.Path, version.Format);
            outcome = await writer.WriteAsync(message.TenantId, version.Id, reader, version.Mapping, ct);
        }
        catch (InvalidDatasetFileException e)
        {
            outcome = ImportOutcome.Failed(ImportErrorReport.FileError(e.Message));
        }

        var now = clock.GetUtcNow();
        if (outcome.Report is { } report)
        {
            await transaction.RollbackToSavepointAsync(Savepoint, ct);
            version.MarkFailed(report, now);
            logger.LogInformation("Import version {VersionId} thất bại: {TotalErrors} lỗi", version.Id, report.TotalErrors);
        }
        else
        {
            version.MarkReady(outcome.RowCount, now);
            dataset.SetCurrentVersion(version.Id, now);
            await PurgeOldVersionsAsync(dataset.Id, version.Id, now, ct);
            await context.Publish(new DatasetVersionReady(message.TenantId, message.DatasetId, message.VersionId), ct);
            logger.LogInformation("Import version {VersionId} xong: {RowCount} dòng", version.Id, outcome.RowCount);
        }

        await db.SaveChangesAsync(ct);
    }

    /// <summary>Giữ dữ liệu của <see cref="DatasetLimits.KeepReadyVersions"/> version Ready mới nhất (tính cả version vừa import).</summary>
    private async Task PurgeOldVersionsAsync(Guid datasetId, Guid currentVersionId, DateTimeOffset now, CancellationToken ct)
    {
        var older = await db.DatasetVersions
            .Where(v => v.DatasetId == datasetId && v.Id != currentVersionId &&
                        v.Status == DatasetVersionStatus.Ready && v.PurgedAt == null)
            .OrderByDescending(v => v.CompletedAt)
            .ToListAsync(ct);
        var toPurge = older.Skip(DatasetLimits.KeepReadyVersions - 1).ToList();
        if (toPurge.Count == 0)
            return;

        var ids = toPurge.Select(v => v.Id).ToList();
        await db.FactSales.Where(f => ids.Contains(f.DatasetVersionId)).ExecuteDeleteAsync(ct);
        foreach (var v in toPurge)
            v.MarkPurged(now);
    }
}
```

`src/ProfitBrain.Infrastructure/Datasets/Consumers/DatasetFaultConsumer.cs`
```csharp
using MassTransit;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Domain.Datasets;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Datasets.Consumers;

/// <summary>Hết lượt retry vì lỗi hạ tầng → version chuyển Failed để người dùng biết và upload lại.</summary>
internal sealed class DatasetFaultConsumer(AppDbContext db, TimeProvider clock, ILogger<DatasetFaultConsumer> logger)
    : IConsumer<Fault<DatasetUploaded>>, IConsumer<Fault<DatasetImportRequested>>
{
    public const string SystemErrorMessage = "Lỗi hệ thống khi xử lý file, vui lòng thử lại.";

    public Task Consume(ConsumeContext<Fault<DatasetUploaded>> context) =>
        MarkFailedAsync(context.Message.Message.VersionId, context.Message, context.CancellationToken);

    public Task Consume(ConsumeContext<Fault<DatasetImportRequested>> context) =>
        MarkFailedAsync(context.Message.Message.VersionId, context.Message, context.CancellationToken);

    private async Task MarkFailedAsync(Guid versionId, Fault fault, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        var version = await db.DatasetVersions.FirstOrDefaultAsync(v => v.Id == versionId, ct);
        if (version is null || !version.IsInProgress)
            return;

        logger.LogError("Xử lý version {VersionId} thất bại sau khi retry: {Error}", versionId,
            fault.Exceptions.FirstOrDefault()?.Message);
        version.MarkFailed(ImportErrorReport.FileError(SystemErrorMessage), clock.GetUtcNow());
        await db.SaveChangesAsync(ct);
    }
}
```

`DatasetWorkerSetup.cs` — thêm `services.AddScoped<FactSalesBulkWriter>();` và trong lambda: `x.AddConsumer<DatasetImportRequestedConsumer>(); x.AddConsumer<DatasetFaultConsumer>();`.

- [ ] **Step 6: Integration test import**

Thêm vào `DatasetImportTests.cs` (thêm `using System.Net.Http.Json; using MassTransit; using Microsoft.Extensions.DependencyInjection; using Npgsql; using ProfitBrain.Contracts.Datasets;`):
```csharp
    private static object Mapping(string culture = "vi-VN") => new
    {
        culture,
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

        var preview = await Viewer.GetFromJsonAsync<JsonElement>($"/api/v1/datasets/{datasetId}/preview");
        var rows = preview.GetProperty("rows").EnumerateArray().ToList();
        rows.Should().HaveCount(3);
        rows[0].GetProperty("txnDate").GetString().Should().Be("2026-03-05");
        rows[0].GetProperty("revenue").GetDecimal().Should().Be(1234567.5m);
        rows[0].GetProperty("cost").GetDecimal().Should().Be(800000m);
        rows[0].GetProperty("extra").GetProperty("Ghi chú").GetString().Should().Be("Khách quen");
        rows[1].GetProperty("extra").GetProperty("Ghi chú").ValueKind.Should().Be(JsonValueKind.Null);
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

        var invalid = await Admin.PostAsJsonAsync(url, new { columns = new Dictionary<string, string> { ["txn_date"] = "Ngày" } });
        invalid.StatusCode.Should().Be(HttpStatusCode.BadRequest);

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
        await using var connection = new NpgsqlConnection(tenant is null ? factory.AdminConnectionString : factory.AppConnectionString);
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
        command.Parameters.Add(new NpgsqlParameter("version", NpgsqlTypes.NpgsqlDbType.Uuid) { Value = (object?)versionId ?? DBNull.Value });
        return (long)(await command.ExecuteScalarAsync())!;
    }
```
Lưu ý test RLS: với role app + tenant B, subquery `dataset_versions` cũng bị RLS lọc → 0 — đúng mục đích. `Infrastructure_failure…` phụ thuộc retry ngắn (`Messaging:RetryIntervalsMs` = 100ms trong `ApiFactory.Settings`).

Run: `dotnet test tests/ProfitBrain.IntegrationTests --filter DatasetImportTests` → PASS. Điểm hay vỡ và cách xử lý:
- `CurrentTransaction` null → outbox của MassTransit không mở transaction EF: xem `UseEntityFrameworkOutbox` đã được gọi trong `AddConfigureEndpointsCallback` chưa; nếu MassTransit dùng transaction riêng, lấy qua `db.Database.CurrentTransaction` sau khi gọi `db.Database.OpenConnectionAsync()`.
- `COPY … not supported with row-level security` → đang COPY thẳng vào `fact_sales`; phải COPY vào `fact_sales_import`.
- Dispose importer chưa complete ném exception → bọc `await using` trong `try { … } catch (PostgresException) when (errors.HasErrors || rows > DatasetLimits.MaxRows) { }` và trả outcome lỗi.

- [ ] **Step 7: Chạy toàn bộ + commit message**

Run: `dotnet build --nologo -v quiet && dotnet test --nologo` → PASS.
```
feat(backend): mapping confirmation, bulk import into fact_sales and preview

- POST /datasets/{id}/versions/{versionId}/mapping validates against detected headers, saves the
  mapping for future uploads and queues the import
- worker: binary COPY into a temp table then INSERT into fact_sales (RLS-safe), all-or-nothing with a
  savepoint and capped error report, keeps 3 ready versions, publishes DatasetVersionReady
- fault consumer marks versions failed after infrastructure retries are exhausted
- GET /datasets/{id}/preview returns up to 100 normalized rows of the current version

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```

---

### Task 7: Dọn dữ liệu khi xóa dataset + tài liệu

**Files:**
- Create: `src/ProfitBrain.Infrastructure/Datasets/Consumers/DatasetDeletedConsumer.cs`
- Modify: `DatasetWorkerSetup.cs`, `tests/ProfitBrain.IntegrationTests/DatasetImportTests.cs`
- Modify: `backend/PROGRESS.md`, `backend/README.md`, memory `backend-sprint-progress.md`

**Interfaces:**
- Consumes: `DatasetDeleted`, `DatasetBlobKeys.DatasetPrefix`, `IBlobStorage.DeletePrefixAsync`.

- [ ] **Step 1: Test xóa dataset (fail)**

Thêm vào `DatasetImportTests.cs` (thêm `using Amazon.S3; using Amazon.S3.Model; using Microsoft.Extensions.Options; using ProfitBrain.Infrastructure.Storage;`):
```csharp
    [DockerFact]
    public async Task Deleting_dataset_removes_rows_and_files()
    {
        var (datasetId, _) = await ImportSalesAsync();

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
            Prefix = ProfitBrain.Application.Datasets.DatasetBlobKeys.DatasetPrefix(ApiFactory.TenantA, datasetId)
        });
        return page.S3Objects?.Count ?? 0;
    }
```
Run: `dotnet test tests/ProfitBrain.IntegrationTests --filter Deleting_dataset_removes_rows_and_files` → FAIL (dữ liệu còn nguyên).

- [ ] **Step 2: Consumer**

`src/ProfitBrain.Infrastructure/Datasets/Consumers/DatasetDeletedConsumer.cs`
```csharp
using MassTransit;
using Microsoft.EntityFrameworkCore;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Application.Datasets;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Infrastructure.Persistence;

namespace ProfitBrain.Infrastructure.Datasets.Consumers;

/// <summary>Dataset đã xóa mềm → xóa fact_sales của mọi version và toàn bộ file. Idempotent, chạy lại an toàn.</summary>
internal sealed class DatasetDeletedConsumer(AppDbContext db, IBlobStorage blobs, TimeProvider clock)
    : IConsumer<DatasetDeleted>
{
    public async Task Consume(ConsumeContext<DatasetDeleted> context)
    {
        db.ChangeTracker.Clear();
        var message = context.Message;
        var ct = context.CancellationToken;
        var versionIds = db.DatasetVersions.Where(v => v.DatasetId == message.DatasetId).Select(v => v.Id);

        await db.FactSales.Where(f => versionIds.Contains(f.DatasetVersionId)).ExecuteDeleteAsync(ct);
        await db.DatasetVersions
            .Where(v => v.DatasetId == message.DatasetId && v.PurgedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(v => v.PurgedAt, clock.GetUtcNow()), ct);
        await blobs.DeletePrefixAsync(DatasetBlobKeys.DatasetPrefix(message.TenantId, message.DatasetId), ct);
    }
}
```
`DatasetWorkerSetup.cs`: thêm `x.AddConsumer<DatasetDeletedConsumer>();`.

Run lại test → PASS.

- [ ] **Step 3: Chạy toàn bộ + các bước CI**

Run:
```bash
dotnet build -c Release --nologo -v quiet
dotnet list package --vulnerable --include-transitive
dotnet ef migrations has-pending-model-changes -p src/ProfitBrain.Infrastructure -s src/ProfitBrain.Infrastructure --no-build --configuration Release
dotnet test -c Release --no-build --nologo
for p in Api Identity Worker; do t=$(echo $p | tr '[:upper:]' '[:lower:]'); docker build -q -f src/ProfitBrain.$p/Dockerfile -t profitbrain-$t:ci . ; done
```
Expected: 0 lỗi build, không package lỗ hổng, migration khớp, mọi test PASS, 3 image build được.

- [ ] **Step 4: Chạy thật end-to-end**

`docker compose up -d`, `.\run-dev.ps1 -Worker`. Bằng token admin (PKCE bằng curl như Sprint 1): tạo dataset → upload file CSV mẫu (tiếng Việt, `;`, BOM) → chờ `AwaitingMapping` → POST mapping gợi ý → chờ `Ready` → `GET /preview` đúng số liệu → upload lại → tự import → `DELETE` → Worker log xóa dữ liệu. Ghi kết quả vào PROGRESS.md.

- [ ] **Step 5: Tài liệu**

`backend/PROGRESS.md`:
- Bảng tổng quan: Sprint 2 → "✅ Xong, đã kiểm chứng trên Docker (… test pass); **chờ review**".
- Bảng quyết định thêm: #17 MassTransit 8.5.10; #18 tách 2 role Postgres (`PostgresAdmin` để migrate, `profitbrain_app` cho ứng dụng); #19 chưa partition `fact_sales`; #20 ExcelDataReader để đọc, ClosedXML chỉ để ghi; #21 COPY vào bảng tạm rồi INSERT (Postgres không cho COPY vào bảng có RLS); #22 upload mới thay thế version `AwaitingMapping`; #23 consumer nằm trong Infrastructure, Worker chỉ là host.
- Mục "Sprint 2: chi tiết": endpoint, luồng trạng thái, consumer, test.
- "Để lại cho sprint sau": partition (6), `CleanupJob` blob mồ côi (6), notification realtime khi import xong (4/5), `KpiRecomputeConsumer` nghe `DatasetVersionReady` (3).
- "Bắt đầu lại ở phiên sau": `docker compose up -d` (cả rabbitmq, minio), Identity phải chạy trước để tạo role app.

`backend/README.md`: trạng thái Sprint 2; lệnh `docker compose up -d postgres redis rabbitmq minio seq`; `.\run-dev.ps1 -Worker`; biến `.env` mới (`POSTGRES_APP_*`, `ConnectionStrings__PostgresAdmin`, `RabbitMq__*`, `Storage__*`); mục "Import dữ liệu" (luồng upload → mapping → import, định dạng file, giới hạn); ghi chú production: role app do DBA tạo (`NOSUPERUSER NOBYPASSRLS`), EF bundle chạy bằng role owner.

Memory `backend-sprint-progress.md`: Sprint 2 done, chờ review; 2 role Postgres; Identity phải chạy trước.

- [ ] **Step 6: Commit message**

```
feat(backend): purge rows and files of deleted datasets; document sprint 2

- worker: DatasetDeletedConsumer removes fact_sales of every version and the dataset blob prefix
- docs: PROGRESS.md and README cover dataset import, new env variables, two database roles

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
```
