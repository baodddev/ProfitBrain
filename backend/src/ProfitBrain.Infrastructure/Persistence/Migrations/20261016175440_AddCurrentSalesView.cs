using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProfitBrain.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCurrentSalesView : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // security_invoker: view chạy bằng quyền người gọi nên RLS của fact_sales/datasets vẫn áp dụng.
            // tenant_id để EF Global Query Filter lọc được; agent chỉ chọn 11 cột nghiệp vụ trong scope CTE.
            migrationBuilder.Sql("""
                CREATE VIEW current_sales WITH (security_invoker = true) AS
                SELECT f.tenant_id, d.id AS dataset_id, f.txn_date, f.product_code, f.product_name, f.category, f.region,
                       f.channel, f.customer_segment, f.quantity, f.revenue, f.cost, f.discount
                FROM fact_sales f
                JOIN datasets d ON d.current_version_id = f.dataset_version_id AND d.deleted_at IS NULL;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP VIEW IF EXISTS current_sales;");
        }
    }
}
