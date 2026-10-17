using ClosedXML.Excel;

namespace ProfitBrain.Infrastructure.Reports;

/// <summary>Excel của báo cáo AI: sheet "Tổng quan" (KPI + nhận xét) và mỗi section một sheet số liệu.</summary>
internal static class ReportExcelRenderer
{
    private const int MaxSheetName = 31;
    private const string Overview = "Tổng quan";
    private static readonly char[] InvalidSheetChars = ['[', ']', ':', '*', '?', '/', '\\'];

    public static byte[] Render(AgentReport report, string datasetName)
    {
        using var workbook = new XLWorkbook();
        WriteOverview(workbook.Worksheets.Add(Overview), report, datasetName);

        var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { Overview };
        foreach (var section in report.Sections)
            WriteSection(workbook.Worksheets.Add(SheetName(section.Title, used)), section);

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return stream.ToArray();
    }

    private static void WriteOverview(IXLWorksheet sheet, AgentReport report, string datasetName)
    {
        sheet.Cell(1, 1).Value = $"Báo cáo kinh doanh — {datasetName}";
        sheet.Cell(1, 1).Style.Font.SetBold().Font.SetFontSize(14);
        sheet.Cell(2, 1).Value = ReportLabels.Period(report.Period);

        var row = 4;
        sheet.Cell(row, 1).Value = "Chỉ số";
        sheet.Cell(row, 2).Value = "Giá trị";
        sheet.Range(row, 1, row, 2).Style.Font.SetBold();
        foreach (var (code, label, percent) in ReportLabels.Kpis)
        {
            row++;
            sheet.Cell(row, 1).Value = label;
            if (report.Kpis.TryGetValue(code, out var value))
            {
                sheet.Cell(row, 2).Value = value;
                sheet.Cell(row, 2).Style.NumberFormat.Format = percent ? "0.00" : "#,##0";
            }
        }

        row += 2;
        foreach (var block in MarkdownLite.Parse(report.Summary))
        {
            var cell = sheet.Cell(row++, 1);
            cell.Value = block is MdBullet ? "• " + block.Text : block.Text;
            if (block is MdHeading)
                cell.Style.Font.SetBold();
        }
        sheet.Column(1).Width = 40;
        sheet.Column(2).Width = 22;
    }

    private static void WriteSection(IXLWorksheet sheet, ReportSection section)
    {
        var columns = section.Columns;
        for (var c = 0; c < columns.Count; c++)
            sheet.Cell(1, c + 1).Value = ReportLabels.Column(columns[c]);
        sheet.Row(1).Style.Font.SetBold();

        for (var r = 0; r < section.Table.Count; r++)
        {
            for (var c = 0; c < columns.Count; c++)
            {
                if (!section.Table[r].TryGetValue(columns[c], out var value))
                    continue;
                var cell = sheet.Cell(r + 2, c + 1);
                if (ReportLabels.NumberOf(value) is { } number)
                {
                    cell.Value = number;
                    cell.Style.NumberFormat.Format = "#,##0";
                }
                else
                {
                    cell.Value = ReportLabels.Text(value);
                }
            }
        }
        sheet.Columns().AdjustToContents();
    }

    /// <summary>Tên sheet Excel: tối đa 31 ký tự, không có []:*?/\, không trùng (không phân biệt hoa thường).</summary>
    private static string SheetName(string title, HashSet<string> used)
    {
        var clean = new string(title.Select(ch => InvalidSheetChars.Contains(ch) ? ' ' : ch).ToArray()).Trim();
        if (clean.Length == 0)
            clean = "Sheet";
        var name = Fit(clean, MaxSheetName);
        for (var i = 2; !used.Add(name); i++)
        {
            var suffix = $" ({i})";
            name = Fit(clean, MaxSheetName - suffix.Length) + suffix;
        }
        return name;
    }

    private static string Fit(string text, int max) => text.Length > max ? text[..max].TrimEnd() : text;
}
