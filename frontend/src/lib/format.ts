const LOCALE = 'vi-VN';
const numberFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export const formatNumber = (v: number | null | undefined) => (v == null ? '—' : numberFormat.format(v));

/** Số lớn đọc nhanh: "259,07 tỷ", "15,51 triệu"; dưới một triệu như `formatNumber`. */
export function formatShort(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${numberFormat.format(v / 1e9)} tỷ`;
  if (abs >= 1e6) return `${numberFormat.format(v / 1e6)} triệu`;
  return numberFormat.format(v);
}

/** DateOnly của API ("2026-03-05") → "05/03/2026". Không đi qua Date để khỏi lệch ngày theo múi giờ. */
export function formatDateOnly(v: string | null | undefined): string {
  if (!v) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
}

/** Thời điểm ISO-8601 → "dd/MM/yyyy HH:mm" theo giờ Việt Nam. */
export function formatDateTime(v: string | null | undefined): string {
  if (!v) return '—';
  const date = new Date(v);
  if (Number.isNaN(date.getTime())) return v;
  const p = Object.fromEntries(dateTimeFormat.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${numberFormat.format(Math.round(value * 10) / 10)} ${units[i]}`;
}
