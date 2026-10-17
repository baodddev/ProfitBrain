using System.Globalization;
using System.Security;
using System.Text;

namespace ProfitBrain.Infrastructure.Reports;

/// <summary>
/// Vẽ biểu đồ của section thành SVG để nhúng vào PDF (QuestPDF <c>.Svg</c>), cùng quy tắc với AgentChart của FE:
/// một chuỗi số liệu, cột <c>x</c> là nhãn, cột <c>y</c> là giá trị; pie tối đa 5 lát + "Khác".
/// </summary>
internal static class SvgChart
{
    private static readonly string[] Series = ["#2563eb", "#0d9488", "#d97706", "#db2777", "#7c3aed"];
    private const string Other = "#9ca3af";
    private const string Ink = "#374151";
    private const string Rule = "#e5e7eb";
    private const int MaxLabel = 14;

    public static string? Render(ReportSection section, int width = 520, int height = 240)
    {
        if (section.Table.Count == 0)
            return null;

        var rows = section.Table
            .Select(r => (
                Label: r.TryGetValue(section.Chart.X, out var x) ? ReportLabels.Text(x) : "",
                Value: Math.Max(0, r.TryGetValue(section.Chart.Y, out var y) ? ReportLabels.NumberOf(y) ?? 0 : 0)))
            .ToList();

        var svg = new StringBuilder();
        svg.Append(CultureInfo.InvariantCulture,
            $"""<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" font-family="Noto Sans, sans-serif" font-size="10">""");
        switch (section.Chart.Type)
        {
            case "pie":
                Pie(svg, rows, width, height);
                break;
            default:
                Cartesian(svg, rows, width, height, line: section.Chart.Type == "line");
                break;
        }
        svg.Append("</svg>");
        return svg.ToString();
    }

    private static void Cartesian(StringBuilder svg, List<(string Label, decimal Value)> rows, int width, int height, bool line)
    {
        var rotate = rows.Count > 6;
        double left = 56, right = 12, top = 12, bottom = rotate ? 64 : 28;
        double plotW = width - left - right, plotH = height - top - bottom;
        var max = (double)rows.Max(r => r.Value);
        if (max <= 0)
            max = 1;
        var band = plotW / rows.Count;
        double X(int i) => left + band * (i + 0.5);
        double Y(decimal v) => top + plotH - (double)v / max * plotH;

        for (var t = 0; t <= 4; t++)
        {
            var value = max * t / 4;
            var y = top + plotH - plotH * t / 4;
            Append(svg, $"""<line x1="{left}" y1="{y}" x2="{width - right}" y2="{y}" stroke="{Rule}" />""");
            Append(svg, $"""<text x="{left - 6}" y="{y + 3}" text-anchor="end" fill="{Ink}">{Compact(value)}</text>""");
        }

        if (line)
        {
            var points = string.Join(' ', rows.Select((r, i) => Fmt($"{X(i)},{Y(r.Value)}")));
            Append(svg, $"""<polyline points="{points}" fill="none" stroke="{Series[0]}" stroke-width="2" />""");
            for (var i = 0; i < rows.Count; i++)
                Append(svg, $"""<circle cx="{X(i)}" cy="{Y(rows[i].Value)}" r="3" fill="{Series[0]}" />""");
        }
        else
        {
            var barW = Math.Min(40, band * 0.7);
            for (var i = 0; i < rows.Count; i++)
            {
                var y = Y(rows[i].Value);
                Append(svg, $"""<rect class="bar" x="{X(i) - barW / 2}" y="{y}" width="{barW}" height="{top + plotH - y}" fill="{Series[0]}" />""");
            }
        }

        for (var i = 0; i < rows.Count; i++)
        {
            var label = Escape(Truncate(rows[i].Label));
            var y = top + plotH + 14;
            if (rotate)
                Append(svg, $"""<text x="{X(i)}" y="{y}" text-anchor="end" fill="{Ink}" transform="rotate(-35 {X(i)} {y})">{label}</text>""");
            else
                Append(svg, $"""<text x="{X(i)}" y="{y}" text-anchor="middle" fill="{Ink}">{label}</text>""");
        }
    }

    private static void Pie(StringBuilder svg, List<(string Label, decimal Value)> rows, int width, int height)
    {
        var slices = rows.Take(5).Select((r, i) => (r.Label, r.Value, Color: Series[i])).ToList();
        var rest = rows.Skip(5).Sum(r => r.Value);
        if (rest > 0)
            slices.Add(("Khác", rest, Other));
        var total = (double)slices.Sum(s => s.Value);

        double r = Math.Min(height / 2.0 - 12, 100), cx = r + 12, cy = height / 2.0, angle = -Math.PI / 2;
        foreach (var (label, value, color) in slices)
        {
            var fraction = total > 0 ? (double)value / total : 0;
            if (fraction >= 0.9999)
            {
                Append(svg, $"""<circle class="slice" cx="{cx}" cy="{cy}" r="{r}" fill="{color}" />""");
                continue;
            }
            var end = angle + fraction * 2 * Math.PI;
            var large = fraction > 0.5 ? 1 : 0;
            Append(svg, $"""<path class="slice" d="M {cx} {cy} L {cx + r * Math.Cos(angle)} {cy + r * Math.Sin(angle)} A {r} {r} 0 {large} 1 {cx + r * Math.Cos(end)} {cy + r * Math.Sin(end)} Z" fill="{color}" stroke="#ffffff" stroke-width="1" />""");
            angle = end;
        }

        var legendX = cx + r + 24;
        var legendY = cy - slices.Count * 18 / 2.0 + 9;
        for (var i = 0; i < slices.Count; i++)
        {
            var (label, value, color) = slices[i];
            var y = legendY + i * 18;
            var percent = total > 0 ? (double)value / total * 100 : 0;
            Append(svg, $"""<rect x="{legendX}" y="{y - 8}" width="10" height="10" rx="2" fill="{color}" />""");
            Append(svg, $"""<text x="{legendX + 16}" y="{y}" fill="{Ink}">{Escape(Truncate(label, 28))}</text>""");
            Append(svg, $"""<text x="{width - 8}" y="{y}" text-anchor="end" fill="{Ink}">{percent.ToString("N1", ReportLabels.Culture)}%</text>""");
        }
    }

    private static string Truncate(string label, int max = MaxLabel) => label.Length <= max ? label : label[..(max - 1)] + "…";

    private static string Escape(string text) => SecurityElement.Escape(text);

    /// <summary>Số ngắn gọn cho trục: 12,5 tỷ / 830 tr / 4,2 N.</summary>
    private static string Compact(double v) => v switch
    {
        >= 1e9 => (v / 1e9).ToString("0.#", ReportLabels.Culture) + " tỷ",
        >= 1e6 => (v / 1e6).ToString("0.#", ReportLabels.Culture) + " tr",
        >= 1e3 => (v / 1e3).ToString("0.#", ReportLabels.Culture) + " N",
        _ => v.ToString("0.#", ReportLabels.Culture)
    };

    // Toạ độ SVG luôn dùng dấu chấm thập phân.
    private static void Append(StringBuilder svg, FormattableString part) => svg.Append(Fmt(part));

    private static string Fmt(FormattableString part) => part.ToString(CultureInfo.InvariantCulture);
}
