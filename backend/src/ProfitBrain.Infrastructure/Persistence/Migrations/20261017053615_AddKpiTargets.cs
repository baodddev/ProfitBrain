using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProfitBrain.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddKpiTargets : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "kpi_targets",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    tenant_id = table.Column<Guid>(type: "uuid", nullable: false),
                    dataset_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kpi_code = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                    month = table.Column<DateOnly>(type: "date", nullable: false),
                    target = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    created_by = table.Column<Guid>(type: "uuid", nullable: false),
                    last_alerted_on = table.Column<DateOnly>(type: "date", nullable: true),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_kpi_targets", x => x.id);
                    table.ForeignKey(
                        name: "fk_kpi_targets_datasets_dataset_id",
                        column: x => x.dataset_id,
                        principalTable: "datasets",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_kpi_targets_tenants_tenant_id",
                        column: x => x.tenant_id,
                        principalTable: "tenants",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_kpi_targets_dataset_id",
                table: "kpi_targets",
                column: "dataset_id");

            migrationBuilder.CreateIndex(
                name: "ix_kpi_targets_tenant_id_dataset_id_kpi_code_month",
                table: "kpi_targets",
                columns: new[] { "tenant_id", "dataset_id", "kpi_code", "month" },
                unique: true);

            migrationBuilder.Sql(RowLevelSecurity.Enable("kpi_targets"));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(RowLevelSecurity.Disable("kpi_targets"));

            migrationBuilder.DropTable(
                name: "kpi_targets");
        }
    }
}
