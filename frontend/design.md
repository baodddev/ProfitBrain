# Design — ProfitBrain

Hệ thiết kế đã chốt cho SPA ProfitBrain. Mọi trang mới (thành viên, vai trò, dataset, KPI, báo cáo…) đọc file này
trước khi viết UI. Không tự chọn lại theme cho từng trang; khi hệ cần mở rộng thì **sửa file này trước**.

Nguồn token duy nhất: [`src/styles/tokens.css`](src/styles/tokens.css) (Tailwind v4 `@theme`, được `src/index.css` import).

## Genre

modern-minimal — theme **Cobalt v3** (Executive Financial Intelligence Workbench: bề mặt tách nhau bằng bậc nền kết hợp viền kiến trúc mảnh `1px border-rule/80`, độ nổi tinh tế `shadow-lift`, số lớn `tabular-nums`, một màu nhấn cobalt). v3 (2026-11-24, quyết định `F24`–`F28`) nâng cấp từ v2 để khắc phục hiện tượng bề mặt phẳng thiếu chiều sâu trên màn hình lớn và thẻ KPI đảo màu chói trên Dark Mode:

### Quyết định thiết kế Cobalt v3 (`F24`–`F28`)

- **F24 — Viền kiến trúc mảnh & phân tách khối (`border-rule/80` + `shadow-lift`):** Cho phép dùng viền `1px` tinh tế (`border-rule/80`) và độ nổi nhẹ (`shadow-lift`) trên `Panel`, `Table`, thẻ KPI, thẻ chỉ số `PageHeader`, và khung hội thoại AI để định hình cấu trúc rõ ràng ở cả giao diện Sáng và Tối. Header của `Panel` có đường phân tách `border-b border-rule/70`.
- **F25 — Bo góc chuẩn SaaS tài chính hiện đại:** `rounded-tag` 4px · `rounded-control` 6px · `rounded-panel` 8px.
- **F26 — Thẻ KPI dẫn dắt tương thích Dark Mode & giàu ngữ cảnh:** Thay thế kiểu đảo màu trắng chói (`bg-ink text-paper-2`) của thẻ Doanh thu bằng bề mặt Hero Cobalt (`border-accent/35 bg-accent-wash/35`), bổ sung biểu tượng ngữ nghĩa, pill biến động (`bg-success-wash text-success` / `bg-danger-wash text-danger`) và thanh tiến độ so với kỳ trước cho toàn bộ 7 thẻ KPI.
- **F27 — Bộ phân tích bảng GFM gốc trong `Markdown.tsx`:** Tự động tách và render bảng Markdown dạng ống (`| Cột | Cột |`) của AI Agent thành bảng HTML `<table>` chuẩn Cobalt v3 có khung cuộn ngang và tiêu đề cột nổi bật.
- **F28 — Cổng xác thực & trạng thái trống giàu thông tin:** `FullPageSpinner`, `FullPageMessage` và `EmptyState` sử dụng bố cục thẻ trung tâm có huy hiệu bảo mật OAuth 2.0 PKCE, thanh tiến trình 3 bước xác thực và khung biểu tượng ngữ nghĩa.

## Macrostructure family

- **Trang app** (toàn bộ SPA hiện tại): **Workbench** — sidebar cố định 16rem (wordmark → khối tổ chức + "Gói …" trên
  nền `paper-3` → nav → tên, phiên, email, Đăng xuất ở đáy; không có nhãn nhóm); vùng nội dung căn trái, tối đa
  `max-w-6xl`. Sidebar (và thanh trên mobile) là **dải than** (`.theme-graphite`) — nhịp tối/sáng duy nhất của app.
  Mục nav đang chọn: nền `paper-3` + biểu tượng cobalt.
  Mỗi trang: `PageHeader` (tiêu đề lớn + hành động → mô tả → dải chỉ số; không breadcrumb, không đường kẻ) rồi các
  `Panel`/`Table`. Trang chi tiết mở đầu bằng thẻ định danh (ô chữ viết tắt + tên lớn + chip), như `ProfilePage`.
- **Số liệu chính** (dashboard): thẻ đầu (doanh thu) là khối than đảo màu `bg-ink text-paper-2`, rộng gấp đôi; các thẻ
  khác `paper-2`. Số tiền lớn rút gọn bằng `formatShort` ("259,07 tỷ"), số đầy đủ trong `title`.
- **Trang hệ thống** (loading, lỗi toàn trang, callback): `FullPageMessage` — wordmark phía trên, một panel căn trái.
- Không có trang marketing/nội dung trong SPA (đăng nhập, đăng ký nằm ở Identity).

## Theme

- `--color-paper` oklch(96.4% 0.006 255) — nền trang
- `--color-paper-2` oklch(99.7% 0.002 250) — bề mặt panel, thẻ, bảng, input (nổi khỏi trang một bậc)
- `--color-paper-3` oklch(93.6% 0.008 255) — hover, vùng chìm, nút phụ, badge trung tính
- `--color-ink` oklch(24% 0.02 258) — tiêu đề, giá trị
- `--color-ink-2` oklch(34% 0.018 257) — chữ thường
- `--color-muted` oklch(50% 0.016 257) — mô tả, nhãn
- `--color-rule` oklch(91.5% 0.008 255) — chỉ cho dòng bảng
- `--color-rule-2` oklch(84% 0.012 255) — viền ô nhập, đường dưới hàng tiêu đề bảng
- `--color-accent` oklch(53.5% 0.2 257) — cobalt, màu nhấn duy nhất (chữ trắng trên nền này đạt 4,5:1;
  `accent-strong` cho hover, `accent-wash` cho nền nhạt)
- Token khai báo trong `@theme static`: Tailwind v4 bỏ biến không có utility nào dùng (`--color-series-*` chỉ đọc qua
  `var()` trong biểu đồ) — bỏ `static` thì biểu đồ vẽ màu đen.
- `--color-focus` = accent
- Trạng thái: `danger` (27°), `success` (155°), `warning` (70°), mỗi màu có bản `-wash`. Chỉ dùng cho thông báo,
  badge, hành động nguy hiểm — không dùng để trang trí.
- `.theme-graphite` — gắn lên một vùng để vùng đó dùng bộ token tối (sidebar). Trên giao diện sáng là than
  oklch(21% 0.016 260); trên giao diện tối chìm hơn nội dung (14.5%). Vùng này phải tự đặt `text-ink-2` vì màu chữ
  kế thừa từ `body` đã được tính sẵn. Không gắn cho vùng nào khác ngoài sidebar.
- `--color-scrim` — lớp phủ sau dialog, luôn tối ở cả hai giao diện (không dùng `bg-ink/…` cho lớp phủ).

### Chế độ tối ("graphite")

- Bật bằng `data-theme="dark"` trên `<html>`. Khối ghi đè nằm cuối `src/styles/tokens.css`; chỉ đổi **giá trị** token,
  tên utility giữ nguyên, nên component **không viết `dark:`**. Biến thể `dark:` có sẵn (bám `data-theme`) cho trường hợp
  token không đủ — cân nhắc thêm token trước.
- Nền than lạnh `paper` oklch(17.5% 0.012 260), panel sáng hơn một bậc (`paper-2` 20.5%); chữ `ink` 94.5%.
- Cobalt sáng lên oklch(69% 0.16 256); `accent-ink` đảo thành than tối để chữ trên nút primary vẫn đủ tương phản.
  `accent-strong` (hover) sáng hơn accent, ngược với giao diện sáng.
- Lựa chọn: script trong `index.html` đặt `data-theme` trước khi vẽ (localStorage `pb-theme`, nếu chưa có thì theo hệ
  điều hành); `src/lib/theme.ts` (`useTheme`) đổi và lưu. Chưa chọn thủ công thì đi theo hệ điều hành khi nó đổi.
- Nút `ThemeToggle` nằm cạnh wordmark (sidebar desktop và thanh trên mobile). Toast đổi theo qua `AppToaster`.

## Typography

- Hai font: Display **Space Grotesk** 500/600, tracking `-0.03em` → `font-display` (tiêu đề, số lớn);
  Body **Inter** 400/500/600 → `font-sans` (mặc định của `body`).
- `font-mono` = font mono của hệ điều hành, **chỉ** cho mã thật (SQL, `<code>` trong Markdown).
- Số: `body` bật `tabular-nums` cho cả app, nên số trong bảng thẳng cột mà không cần class. Số tiền canh phải trong bảng.
- Tiêu đề trang: `text-title` (clamp 2 → 2.75rem / 1.05). Tiêu đề panel/dialog: `font-display text-lg font-semibold`.
- Nhãn: `text-label` (13px, chữ thường) màu `muted` — tiêu đề cột bảng, nhãn trong `dl`, badge, thời điểm.
- Chỉ số lớn: `font-display text-readout` (2rem) trong dải chỉ số của `PageHeader` (`stats`), nhãn `text-label` bên
  dưới. **Chỉ đưa số liệu thật**; chưa tải xong thì `—`.
- Văn bản AI (Markdown): 16px, tối đa 72 ký tự mỗi dòng.
- Token cỡ chữ / bo góc / bóng mới phải khai báo thêm trong `src/lib/cn.ts` (tailwind-merge), nếu không `cn()` sẽ
  xóa nhầm class.
- Hai font nạp từ Google Fonts ở `index.html`, có subset tiếng Việt. Không bao giờ in nghiêng tiêu đề.

## Spacing

Thang 4pt mặc định của Tailwind (`p-1` = 4px…). Nhịp chuẩn: panel `px-6 py-5`, giữa các panel `space-y-6`,
dưới `PageHeader` `mb-10`, vùng nội dung `py-8 md:py-12`.

## Hình khối

- Bo góc gần vuông: `rounded-tag` 3px (badge) · `rounded-control` 4px (nút, input, mục nav) · `rounded-panel` 4px
  (panel, bảng, dialog).
- Chiều sâu đến từ **bậc nền** (`paper` → `paper-2` → `paper-3`), không từ viền hay bóng. `shadow-overlay` chỉ cho
  lớp nổi (dialog, popover thông báo, toast). Chân dialog là dải `paper-3`, không kẻ đường.
- Không pill, không gradient, không glassmorphism, không texture nền.

## Motion

- Easing: `ease-out` = cubic-bezier(0.16, 1, 0.3, 1); `ease-in`, `ease-in-out` có sẵn.
- Hover/đổi trạng thái: `transition-colors duration-150`. Nút nhấn: `active:translate-y-px`.
- Dialog: overlay `animate-fade-in` (160ms), nội dung `animate-dialog-in` (200ms, fade + scale 0.98);
  `prefers-reduced-motion` → chỉ fade.
- Không reveal khi cuộn, không bounce. Vòng focus hiện tức thì (`outline-2 outline-focus`), không animate.

## Microinteractions stance

- Thành công: toast ngắn (sonner, đã chỉnh theo token trong `main.tsx`) hoặc im lặng nếu UI đã tự thay đổi.
- Hành động phá hủy (thu hồi, xóa, khóa): `ConfirmDialog tone="danger"`.
- Đang tải: nút giữ nhãn + spinner (`loading`), không đổi chữ thành "Đang…". Với bảng và khối thẻ đang tải lần đầu, dùng `Skeleton` (`TableSkeleton`, `KpiCardsSkeleton`) trên nền `paper-3` để giữ bố cục, không nhảy trang.
- Lỗi tải dữ liệu: khối `ErrorBanner` (`role="alert"`, nền `danger-wash`, không viền) kèm nút "Thử lại" khi có thể tải lại; lỗi form: dưới field, `text-danger`.
- Sao chép mã (SQL): `CopyButton` (`variant="ghost"`, đổi sang biểu tượng tích xanh `text-success` "Đã chép" trong 2 giây).

## CTA voice

- Chính: `Button` primary — nền cobalt, 6px, động từ cụ thể ("Lưu thay đổi", "Tải file lên"). **Tối đa một nút primary mỗi vùng.**
- Phụ: `secondary` — nền `paper-3`, không viền.
- Nguy hiểm: `danger`. Hành động nhẹ trong danh sách/sidebar: `ghost`.
- Link văn bản: `text-accent hover:text-accent-strong hover:underline underline-offset-4`.

## Per-page allowances

- Trang app KHÔNG dùng hình minh họa/enrichment — dữ liệu là nội dung.
- Biểu đồ (sprint KPI/báo cáo) dùng accent cho chuỗi chính, xám `muted`/`rule-2` cho chuỗi phụ; mở rộng file này khi cần
  bảng màu phân loại.

## What pages MUST share

- `Wordmark` (vạch cobalt + "ProfitBrain"), `AppShell`, `PageHeader`, `Panel`, `Table`, `Badge`, `Button`.
- Màu nhấn và vị trí của nó (< 5% màn hình): nút primary, biểu tượng nav đang chọn, focus, link, chuỗi biểu đồ chính.
- Cặp font và kiểu nhãn `text-label` chữ thường.

## What pages MAY differ on

- Bố cục bên trong vùng nội dung: danh sách (bảng + thanh lọc), chi tiết (`dl` dạng `InfoRow` như `ProfilePage`),
  wizard (các `Panel` đánh số theo bước — chỉ khi nội dung thật sự có thứ tự).

## Quy đổi khi chép code mẫu từ `frontend-plan.md`

Code mẫu của các task FE-2/FE-3 viết trước khi có hệ này. Khi chép, đổi class theo bảng:

| Cũ                                              | Mới                                       |
| ----------------------------------------------- | ----------------------------------------- |
| `bg-white`                                      | `bg-paper-2`                              |
| `bg-slate-50`                                   | `bg-paper`                                |
| `bg-slate-100`, `hover:bg-slate-100`            | `bg-paper-3`, `hover:bg-paper-3`          |
| `text-slate-900`, `text-slate-800`              | `text-ink`                                |
| `text-slate-700`, `text-slate-600`              | `text-ink-2`                              |
| `text-slate-500`, `text-slate-400`              | `text-muted`                              |
| `border-slate-200` quanh khối, `divide-slate-*` | bỏ viền; `divide-rule` chỉ giữa dòng bảng |
| `border-slate-300`                              | `border-rule-2`                           |
| `text-red-600`, `bg-red-50`                     | `text-danger`, `bg-danger-wash`           |
| `text-emerald-*`, `text-amber-*`                | `text-success`, `text-warning`            |
| `text-brand-700`, `bg-brand-50`                 | `text-accent-strong`, `bg-accent-wash`    |
| `rounded-lg` (control) / `rounded-xl` (card)    | `rounded-control` / `rounded-panel`       |
| `shadow-sm`, `shadow-xl`, `border` trên card    | bỏ; dùng nền `bg-paper-2` (Panel)         |
| `font-mono`, `uppercase`, `tracking-wide`       | bỏ (mono chỉ cho mã thật)                 |
| thẻ card tự viết                                | `<Panel title=…>`                         |

`brand-*` vẫn tồn tại (ánh xạ về cobalt) để không vỡ code cũ, nhưng code mới dùng tên ngữ nghĩa.

## Exports

### tokens.css / Tailwind v4 `@theme`

Chính là [`src/styles/tokens.css`](src/styles/tokens.css) — sao chép nguyên file sang dự án Tailwind v4 khác.
Dự án không dùng Tailwind: đổi `@theme {` thành `:root {` và bỏ khối `@keyframes`.

### DTCG `tokens.json`

```json
{
  "color": {
    "paper": { "$value": "oklch(96.4% 0.006 255)", "$type": "color" },
    "paper-2": { "$value": "oklch(99.7% 0.002 250)", "$type": "color" },
    "paper-3": { "$value": "oklch(93.6% 0.008 255)", "$type": "color" },
    "ink": { "$value": "oklch(24% 0.02 258)", "$type": "color" },
    "ink-2": { "$value": "oklch(34% 0.018 257)", "$type": "color" },
    "muted": { "$value": "oklch(50% 0.016 257)", "$type": "color" },
    "rule": { "$value": "oklch(91.5% 0.008 255)", "$type": "color" },
    "rule-2": { "$value": "oklch(84% 0.012 255)", "$type": "color" },
    "accent": { "$value": "oklch(53.5% 0.2 257)", "$type": "color" },
    "accent-strong": { "$value": "oklch(46% 0.18 258)", "$type": "color" },
    "danger": { "$value": "oklch(54% 0.19 27)", "$type": "color" },
    "success": { "$value": "oklch(50% 0.12 155)", "$type": "color" },
    "warning": { "$value": "oklch(52% 0.11 70)", "$type": "color" }
  },
  "font": {
    "display": { "$value": "Space Grotesk", "$type": "fontFamily" },
    "body": { "$value": "Inter", "$type": "fontFamily" },
    "mono": { "$value": "ui-monospace", "$type": "fontFamily" }
  },
  "radius": {
    "tag": { "$value": "3px", "$type": "dimension" },
    "control": { "$value": "4px", "$type": "dimension" },
    "panel": { "$value": "4px", "$type": "dimension" }
  }
}
```

### shadcn/ui CSS variables

```css
:root {
  --background: oklch(96.4% 0.006 255);
  --foreground: oklch(24% 0.02 258);
  --card: oklch(99.7% 0.002 250);
  --primary: oklch(53.5% 0.2 257);
  --primary-foreground: oklch(99% 0.004 250);
  --muted: oklch(93.6% 0.008 255);
  --muted-foreground: oklch(50% 0.016 257);
  --destructive: oklch(54% 0.19 27);
  --border: oklch(91.5% 0.008 255);
  --input: oklch(84% 0.012 255);
  --ring: oklch(53.5% 0.2 257);
  --radius: 4px;
}
```
