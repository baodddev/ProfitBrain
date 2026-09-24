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
        var mapper = new RowMapper(reader.Headers, mapping);
        var connection = (NpgsqlConnection)db.Database.GetDbConnection();
        await ExecuteAsync(connection, """
            CREATE TEMP TABLE fact_sales_import (
                tenant_id uuid, dataset_version_id uuid, txn_date date,
                product_code varchar(500), product_name varchar(500), category varchar(500),
                region varchar(500), channel varchar(500), customer_segment varchar(500),
                quantity numeric(18,4), revenue numeric(18,2), cost numeric(18,2), discount numeric(18,2),
                extra jsonb) ON COMMIT DROP
            """, ct);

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
