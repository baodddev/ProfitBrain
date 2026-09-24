using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace ProfitBrain.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDatasets : Migration
    {
        // Bảng dữ liệu kinh doanh: RLS theo tenant là lớp phòng thủ thứ hai sau Global Query Filter.
        private static readonly string[] RlsTables = ["datasets", "dataset_versions", "fact_sales"];

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "datasets",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    tenant_id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    description = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    source_type = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    schema_json = table.Column<string>(type: "jsonb", nullable: true),
                    current_version_id = table.Column<Guid>(type: "uuid", nullable: true),
                    created_by = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    deleted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_datasets", x => x.id);
                    table.ForeignKey(
                        name: "fk_datasets_tenants_tenant_id",
                        column: x => x.tenant_id,
                        principalTable: "tenants",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "dataset_versions",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    tenant_id = table.Column<Guid>(type: "uuid", nullable: false),
                    dataset_id = table.Column<Guid>(type: "uuid", nullable: false),
                    file_path = table.Column<string>(type: "text", nullable: false),
                    original_file_name = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    file_size = table.Column<long>(type: "bigint", nullable: false),
                    format = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    status = table.Column<short>(type: "smallint", nullable: false),
                    detected_columns = table.Column<string>(type: "jsonb", nullable: true),
                    mapping_json = table.Column<string>(type: "jsonb", nullable: true),
                    row_count = table.Column<int>(type: "integer", nullable: true),
                    error_report = table.Column<string>(type: "jsonb", nullable: true),
                    created_by = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    completed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    purged_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_dataset_versions", x => x.id);
                    table.ForeignKey(
                        name: "fk_dataset_versions_datasets_dataset_id",
                        column: x => x.dataset_id,
                        principalTable: "datasets",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "fact_sales",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    tenant_id = table.Column<Guid>(type: "uuid", nullable: false),
                    dataset_version_id = table.Column<Guid>(type: "uuid", nullable: false),
                    txn_date = table.Column<DateOnly>(type: "date", nullable: false),
                    product_code = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    product_name = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    category = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    region = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    channel = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    customer_segment = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    quantity = table.Column<decimal>(type: "numeric(18,4)", precision: 18, scale: 4, nullable: true),
                    revenue = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    cost = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: true),
                    discount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: true),
                    extra = table.Column<string>(type: "jsonb", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_fact_sales", x => x.id);
                    table.ForeignKey(
                        name: "fk_fact_sales_dataset_versions_dataset_version_id",
                        column: x => x.dataset_version_id,
                        principalTable: "dataset_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_dataset_versions_dataset_id",
                table: "dataset_versions",
                column: "dataset_id");

            migrationBuilder.CreateIndex(
                name: "ix_dataset_versions_tenant_id_dataset_id_created_at",
                table: "dataset_versions",
                columns: new[] { "tenant_id", "dataset_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "ix_datasets_tenant_id_name",
                table: "datasets",
                columns: new[] { "tenant_id", "name" },
                unique: true,
                filter: "deleted_at IS NULL");

            migrationBuilder.CreateIndex(
                name: "ix_fact_sales_dataset_version_id",
                table: "fact_sales",
                column: "dataset_version_id");

            migrationBuilder.CreateIndex(
                name: "ix_fact_sales_tenant_id_dataset_version_id_product_code",
                table: "fact_sales",
                columns: new[] { "tenant_id", "dataset_version_id", "product_code" });

            migrationBuilder.CreateIndex(
                name: "ix_fact_sales_tenant_id_dataset_version_id_region",
                table: "fact_sales",
                columns: new[] { "tenant_id", "dataset_version_id", "region" });

            migrationBuilder.CreateIndex(
                name: "ix_fact_sales_tenant_id_dataset_version_id_txn_date",
                table: "fact_sales",
                columns: new[] { "tenant_id", "dataset_version_id", "txn_date" });

            foreach (var table in RlsTables)
                migrationBuilder.Sql(RowLevelSecurity.Enable(table));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            foreach (var table in RlsTables)
                migrationBuilder.Sql(RowLevelSecurity.Disable(table));

            migrationBuilder.DropTable(
                name: "fact_sales");

            migrationBuilder.DropTable(
                name: "dataset_versions");

            migrationBuilder.DropTable(
                name: "datasets");
        }
    }
}
