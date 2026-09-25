# Design — ProfitBrain

Hệ thiết kế đã chốt cho SPA ProfitBrain. Mọi trang mới (thành viên, vai trò, dataset, KPI, báo cáo…) đọc file này
trước khi viết UI. Không tự chọn lại theme cho từng trang; khi hệ cần mở rộng thì **sửa file này trước**.

Nguồn token duy nhất: [`src/styles/tokens.css`](src/styles/tokens.css) (Tailwind v4 `@theme`, được `src/index.css` import).

## Genre

modern-minimal — theme **Cobalt** (bảng đồng hồ tài chính: nền trắng lạnh, đường kẻ mảnh, một màu nhấn cobalt).

## Macrostructure family

- **Trang app** (toàn bộ SPA hiện tại): **Workbench** — sidebar cố định 16rem (wordmark → tổ chức + gói →
  nhóm "Không gian làm việc" → nhóm "Tài khoản" + email + Đăng xuất ở đáy); vùng nội dung căn trái, tối đa `max-w-5xl`.
  Sidebar (và thanh trên mobile) là **dải than** (`.theme-graphite`) — nhịp tối/sáng duy nhất của app.
  Mỗi trang: `PageHeader` (breadcrumb mono → tiêu đề Space Grotesk + hành động → mô tả → dải chỉ số, kẻ một đường
  phía dưới) rồi các `Panel`/`Table`. Trang chi tiết mở đầu bằng thẻ định danh (ô chữ viết tắt + tên lớn + chip), như
  `ProfilePage`.
- **Trang hệ thống** (loading, lỗi toàn trang, callback): `FullPageMessage` — wordmark phía trên, một panel căn trái.
- Không có trang marketing/nội dung trong SPA (đăng nhập, đăng ký nằm ở Identity).

## Theme

- `--color-paper` oklch(98.5% 0.004 250) — nền trang
- `--color-paper-2` oklch(99.6% 0.002 250) — bề mặt panel, sidebar, input
- `--color-paper-3` oklch(96.4% 0.006 252) — hover, vùng chìm, badge trung tính
- `--color-ink` oklch(24% 0.02 258) — tiêu đề, giá trị
- `--color-ink-2` oklch(34% 0.018 257) — chữ thường
- `--color-muted` oklch(50% 0.016 257) — mô tả, nhãn
- `--color-rule` oklch(91.5% 0.008 255) — đường kẻ, viền panel
- `--color-rule-2` oklch(84% 0.012 255) — viền control
- `--color-accent` oklch(58% 0.2 256) — cobalt, màu nhấn duy nhất (`accent-strong` cho hover, `accent-wash` cho nền nhạt)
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

- Display: **Space Grotesk** 500/600, `font-style: normal`, tracking `-0.02em` → `font-display`
- Body: **Inter** 400/500 → `font-sans` (mặc định của `body`)
- Mono: **JetBrains Mono** 400/500 → `font-mono` (tự bật `tabular-nums`)
- Tiêu đề trang: `text-title` (clamp 1.75 → 2.25rem / 1.1). Tiêu đề panel/dialog: `font-display text-base|text-lg font-semibold`.
- Nhãn máy: `text-label font-mono uppercase` (11px, tracking 0.06em) — tiêu đề cột bảng, nhãn trong `dl`, nhóm nav, badge.
- Chỉ số lớn: `text-readout font-mono` (1.5rem) trong dải chỉ số của `PageHeader` (`stats`), nhãn `text-label` bên
  dưới; chỉ số đầu mang vạch cobalt, các chỉ số sau vạch `rule-2`. **Chỉ đưa số liệu thật**; chưa tải xong thì `—`.
- Token cỡ chữ / bo góc / bóng mới phải khai báo thêm trong `src/lib/cn.ts` (tailwind-merge), nếu không `cn()` sẽ
  xóa nhầm class.
- **Số liệu** (tiền, số dòng, thời điểm, mã, email, client id): `font-mono`. Số tiền canh phải trong bảng.
- Cả ba font nạp từ Google Fonts ở `index.html`, có subset tiếng Việt. Không bao giờ in nghiêng tiêu đề.

## Spacing

Thang 4pt mặc định của Tailwind (`p-1` = 4px…). Nhịp chuẩn: panel `px-5 py-4|py-5`, giữa các panel `space-y-6`,
dưới `PageHeader` `mb-8`, vùng nội dung `py-8 md:py-12`.

## Hình khối

- Bo góc: `rounded-tag` 4px (badge) · `rounded-control` 6px (nút, input, mục nav) · `rounded-panel` 10px (panel, bảng, dialog).
- Chiều sâu đến từ **viền 1px**, không từ bóng. `shadow-overlay` chỉ cho lớp nổi (dialog, toast).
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
- Đang tải: nút giữ nhãn + spinner (`loading`), không đổi chữ thành "Đang…".
- Lỗi tải dữ liệu: khối `role="alert"` nền `danger-wash`; lỗi form: dưới field, `text-danger`.

## CTA voice

- Chính: `Button` primary — nền cobalt, 6px, động từ cụ thể ("Lưu thay đổi", "Tải file lên"). **Tối đa một nút primary mỗi vùng.**
- Phụ: `secondary` — viền `rule-2`, nền `paper-2`.
- Nguy hiểm: `danger`. Hành động nhẹ trong danh sách/sidebar: `ghost`.
- Link văn bản: `text-accent hover:text-accent-strong hover:underline underline-offset-4`.

## Per-page allowances

- Trang app KHÔNG dùng hình minh họa/enrichment — dữ liệu là nội dung.
- Biểu đồ (sprint KPI/báo cáo) dùng accent cho chuỗi chính, xám `muted`/`rule-2` cho chuỗi phụ; mở rộng file này khi cần
  bảng màu phân loại.

## What pages MUST share

- `Wordmark` (vạch cobalt + "ProfitBrain"), `AppShell`, `PageHeader`, `Panel`, `Table`, `Badge`, `Button`.
- Màu nhấn và vị trí của nó (< 5% màn hình): nút primary, vạch nav đang chọn, focus, link.
- Cặp font và kiểu nhãn mono in hoa.

## What pages MAY differ on

- Bố cục bên trong vùng nội dung: danh sách (bảng + thanh lọc), chi tiết (`dl` dạng `InfoRow` như `ProfilePage`),
  wizard (các `Panel` đánh số theo bước — chỉ khi nội dung thật sự có thứ tự).

## Quy đổi khi chép code mẫu từ `frontend-plan.md`

Code mẫu của các task FE-2/FE-3 viết trước khi có hệ này. Khi chép, đổi class theo bảng:

| Cũ                                           | Mới                                    |
| -------------------------------------------- | -------------------------------------- |
| `bg-white`                                   | `bg-paper-2`                           |
| `bg-slate-50`                                | `bg-paper`                             |
| `bg-slate-100`, `hover:bg-slate-100`         | `bg-paper-3`, `hover:bg-paper-3`       |
| `text-slate-900`, `text-slate-800`           | `text-ink`                             |
| `text-slate-700`, `text-slate-600`           | `text-ink-2`                           |
| `text-slate-500`, `text-slate-400`           | `text-muted`                           |
| `border-slate-200`, `divide-slate-*`         | `border-rule`, `divide-rule`           |
| `border-slate-300`                           | `border-rule-2`                        |
| `text-red-600`, `bg-red-50`                  | `text-danger`, `bg-danger-wash`        |
| `text-emerald-*`, `text-amber-*`             | `text-success`, `text-warning`         |
| `text-brand-700`, `bg-brand-50`              | `text-accent-strong`, `bg-accent-wash` |
| `rounded-lg` (control) / `rounded-xl` (card) | `rounded-control` / `rounded-panel`    |
| `shadow-sm`, `shadow-xl` trên card           | bỏ; dùng viền `border-rule`            |
| thẻ card tự viết                             | `<Panel title=…>`                      |

`brand-*` vẫn tồn tại (ánh xạ về cobalt) để không vỡ code cũ, nhưng code mới dùng tên ngữ nghĩa.

## Exports

### tokens.css / Tailwind v4 `@theme`

Chính là [`src/styles/tokens.css`](src/styles/tokens.css) — sao chép nguyên file sang dự án Tailwind v4 khác.
Dự án không dùng Tailwind: đổi `@theme {` thành `:root {` và bỏ khối `@keyframes`.

### DTCG `tokens.json`

```json
{
  "color": {
    "paper": { "$value": "oklch(98.5% 0.004 250)", "$type": "color" },
    "paper-2": { "$value": "oklch(99.6% 0.002 250)", "$type": "color" },
    "paper-3": { "$value": "oklch(96.4% 0.006 252)", "$type": "color" },
    "ink": { "$value": "oklch(24% 0.02 258)", "$type": "color" },
    "ink-2": { "$value": "oklch(34% 0.018 257)", "$type": "color" },
    "muted": { "$value": "oklch(50% 0.016 257)", "$type": "color" },
    "rule": { "$value": "oklch(91.5% 0.008 255)", "$type": "color" },
    "rule-2": { "$value": "oklch(84% 0.012 255)", "$type": "color" },
    "accent": { "$value": "oklch(58% 0.2 256)", "$type": "color" },
    "accent-strong": { "$value": "oklch(50% 0.19 257)", "$type": "color" },
    "danger": { "$value": "oklch(54% 0.19 27)", "$type": "color" },
    "success": { "$value": "oklch(50% 0.12 155)", "$type": "color" },
    "warning": { "$value": "oklch(52% 0.11 70)", "$type": "color" }
  },
  "font": {
    "display": { "$value": "Space Grotesk", "$type": "fontFamily" },
    "body": { "$value": "Inter", "$type": "fontFamily" },
    "mono": { "$value": "JetBrains Mono", "$type": "fontFamily" }
  },
  "radius": {
    "tag": { "$value": "4px", "$type": "dimension" },
    "control": { "$value": "6px", "$type": "dimension" },
    "panel": { "$value": "10px", "$type": "dimension" }
  }
}
```

### shadcn/ui CSS variables

```css
:root {
  --background: oklch(98.5% 0.004 250);
  --foreground: oklch(24% 0.02 258);
  --card: oklch(99.6% 0.002 250);
  --primary: oklch(58% 0.2 256);
  --primary-foreground: oklch(99% 0.004 250);
  --muted: oklch(96.4% 0.006 252);
  --muted-foreground: oklch(50% 0.016 257);
  --destructive: oklch(54% 0.19 27);
  --border: oklch(91.5% 0.008 255);
  --input: oklch(84% 0.012 255);
  --ring: oklch(58% 0.2 256);
  --radius: 10px;
}
```
