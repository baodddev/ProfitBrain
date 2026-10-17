using System.Reflection;
using QuestPDF.Drawing;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace ProfitBrain.Infrastructure.Reports;

/// <summary>PDF của báo cáo AI: KPI, từng section (biểu đồ SVG + bảng), rồi nhận xét/đề xuất của agent.</summary>
internal static class ReportPdfRenderer
{
    private const string Font = "Noto Sans";
    private const string Accent = "#1d4ed8";
    private const string Muted = "#6b7280";
    private const string Rule = "#e5e7eb";

    static ReportPdfRenderer()
    {
        QuestPDF.Settings.License = LicenseType.Community;
        // Font nhúng trong assembly: container Linux không có font tiếng Việt.
        var assembly = Assembly.GetExecutingAssembly();
        foreach (var name in new[] { "fonts.NotoSans-Regular.ttf", "fonts.NotoSans-Bold.ttf" })
        {
            using var stream = assembly.GetManifestResourceStream(name)
                ?? throw new InvalidOperationException($"Thiếu font nhúng {name}.");
            FontManager.RegisterFont(stream);
        }
    }

    public static byte[] Render(AgentReport report, string datasetName) =>
        Document.Create(document => document.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(40);
            page.DefaultTextStyle(t => t.FontFamily(Font).FontSize(10).LineHeight(1.3f));

            page.Header().PaddingBottom(12).Column(header =>
            {
                header.Item().Text($"Báo cáo kinh doanh — {datasetName}").FontSize(18).Bold().FontColor(Accent);
                header.Item().Text(ReportLabels.Period(report.Period)).FontColor(Muted);
            });

            page.Content().Column(content =>
            {
                content.Spacing(14);
                content.Item().Element(c => Kpis(c, report));
                // Còn dưới ~260pt thì sang trang mới, để tiêu đề không nằm một mình cuối trang, tách khỏi biểu đồ.
                foreach (var section in report.Sections)
                    content.Item().EnsureSpace(260).Element(c => Section(c, section));
                content.Item().Element(c => Summary(c, report.Summary));
            });

            page.Footer().AlignCenter().Text(t =>
            {
                t.DefaultTextStyle(s => s.FontColor(Muted).FontSize(9));
                t.Span("Trang ");
                t.CurrentPageNumber();
                t.Span("/");
                t.TotalPages();
            });
        })).GeneratePdf();

    private static void Kpis(IContainer container, AgentReport report) => container.Column(column =>
    {
        column.Item().PaddingBottom(4).Text("Chỉ số chính").FontSize(13).Bold();
        column.Item().Table(table =>
        {
            table.ColumnsDefinition(c =>
            {
                c.RelativeColumn(3);
                c.RelativeColumn(2);
            });
            foreach (var (code, label, percent) in ReportLabels.Kpis)
            {
                table.Cell().Element(Cell).Text(label);
                table.Cell().Element(Cell).AlignRight()
                    .Text(report.Kpis.TryGetValue(code, out var v) ? ReportLabels.Number(v, percent) : "—").Bold();
            }
        });
    });

    private static void Section(IContainer container, ReportSection section) => container.Column(column =>
    {
        column.Item().PaddingBottom(4).Text(section.Title).FontSize(13).Bold();
        if (SvgChart.Render(section) is { } svg)
            column.Item().PaddingBottom(6).Height(170).Svg(svg);

        var columns = section.Columns;
        if (columns.Count == 0)
            return;
        column.Item().Table(table =>
        {
            table.ColumnsDefinition(c =>
            {
                c.RelativeColumn(3);
                for (var i = 1; i < columns.Count; i++)
                    c.RelativeColumn(2);
            });
            table.Header(header =>
            {
                for (var i = 0; i < columns.Count; i++)
                {
                    var target = header.Cell().Element(HeaderCell);
                    (i == 0 ? target : target.AlignRight()).Text(ReportLabels.Column(columns[i])).Bold();
                }
            });
            foreach (var row in section.Table)
            {
                for (var i = 0; i < columns.Count; i++)
                {
                    var text = row.TryGetValue(columns[i], out var cell) ? ReportLabels.Text(cell) : "";
                    var target = table.Cell().Element(Cell);
                    (i == 0 ? target : target.AlignRight()).Text(text);
                }
            }
        });
    });

    private static void Summary(IContainer container, string summary) => container.Column(column =>
    {
        column.Spacing(4);
        foreach (var block in MarkdownLite.Parse(summary))
        {
            switch (block)
            {
                case MdHeading h:
                    column.Item().PaddingTop(6).Text(h.Text).FontSize(13).Bold();
                    break;
                case MdBullet b:
                    column.Item().Row(row =>
                    {
                        row.ConstantItem(12).Text("•");
                        row.RelativeItem().Text(b.Text);
                    });
                    break;
                default:
                    column.Item().Text(block.Text);
                    break;
            }
        }
    });

    private static IContainer Cell(IContainer c) =>
        c.BorderBottom(0.5f).BorderColor(Rule).PaddingVertical(3).PaddingHorizontal(4);

    private static IContainer HeaderCell(IContainer c) =>
        c.BorderBottom(1).BorderColor(Muted).PaddingVertical(3).PaddingHorizontal(4);
}
