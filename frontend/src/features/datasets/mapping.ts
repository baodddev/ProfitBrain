import type { DatasetField, DatasetSchema, DetectedColumns } from './types';

export interface MappingValues {
  culture: string;
  /** Rỗng = để backend tự nhận định dạng. */
  dateFormat: string;
  /** key trường chuẩn → tên cột trong file; '' = không dùng. */
  columns: Record<string, string>;
  extraColumns: string[];
}

export const CULTURES = [
  { value: 'vi-VN', label: 'Việt Nam (1.234.567,5 · ngày/tháng/năm)' },
  { value: 'en-US', label: 'Mỹ (1,234,567.5 · tháng/ngày/năm)' },
];

const norm = (s: string) => s.trim().toLowerCase();

export function initialMappingValues(detected: DetectedColumns, fields: DatasetField[]): MappingValues {
  const headers = new Set(detected.headers);
  const suggested = detected.suggestedMapping;
  const columns = Object.fromEntries(
    fields.map((f) => {
      const column = suggested.columns[f.key];
      return [f.key, column && headers.has(column) ? column : ''];
    }),
  );
  return {
    culture: suggested.culture || 'vi-VN',
    dateFormat: suggested.dateFormat ?? '',
    columns,
    extraColumns: suggested.extraColumns.filter((c) => headers.has(c)),
  };
}

/** Cùng quy tắc với `SchemaRules.Validate` của backend để báo lỗi ngay, không chờ round-trip. */
export function validateMapping(values: MappingValues, fields: DatasetField[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (f.required && !values.columns[f.key])
      errors[`columns.${f.key}`] = `Bắt buộc chọn cột cho '${f.label}'`;
  }
  const counts = new Map<string, number>();
  for (const c of [...Object.values(values.columns).filter(Boolean), ...values.extraColumns]) {
    counts.set(norm(c), (counts.get(norm(c)) ?? 0) + 1);
  }
  for (const [key, column] of Object.entries(values.columns)) {
    if (column && (counts.get(norm(column)) ?? 0) > 1)
      errors[`columns.${key}`] = `Cột '${column}' được chọn nhiều lần`;
  }
  const df = values.dateFormat.trim();
  if (df && (df.length > 50 || !df.includes('y') || !df.includes('M') || !df.includes('d')))
    errors.dateFormat = 'Định dạng ngày phải có năm (y), tháng (M) và ngày (d)';
  return errors;
}

export function toDatasetSchema(values: MappingValues): DatasetSchema {
  const columns = Object.fromEntries(Object.entries(values.columns).filter(([, c]) => c));
  const mapped = new Set(Object.values(columns).map(norm));
  return {
    culture: values.culture,
    dateFormat: values.dateFormat.trim() || null,
    columns,
    extraColumns: values.extraColumns.filter((c) => !mapped.has(norm(c))),
  };
}

export function unmappedHeaders(headers: string[], values: MappingValues): string[] {
  const mapped = new Set(Object.values(values.columns).filter(Boolean).map(norm));
  return headers.filter((h) => !mapped.has(norm(h)));
}

export function sampleValues(detected: DetectedColumns, header: string, n = 3): string[] {
  const index = detected.headers.indexOf(header);
  if (index < 0) return [];
  return detected.sampleRows
    .map((row) => row[index])
    .filter((v): v is string => !!v && v.trim() !== '')
    .slice(0, n);
}
