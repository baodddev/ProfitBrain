using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProfitBrain.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class GuardConcurrentDatasetVersions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_dataset_versions_dataset_id",
                table: "dataset_versions");

            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "dataset_versions",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);

            migrationBuilder.CreateIndex(
                name: "ux_dataset_versions_dataset_id_busy",
                table: "dataset_versions",
                column: "dataset_id",
                unique: true,
                filter: "status IN (0, 1, 3)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ux_dataset_versions_dataset_id_busy",
                table: "dataset_versions");

            migrationBuilder.DropColumn(
                name: "xmin",
                table: "dataset_versions");

            migrationBuilder.CreateIndex(
                name: "ix_dataset_versions_dataset_id",
                table: "dataset_versions",
                column: "dataset_id");
        }
    }
}
