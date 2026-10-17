/** Khớp DTO backend `ProfitBrain.Application.Datasets` (Sprint 2); enum là chuỗi. */
export type DatasetVersionStatus =
  'Pending' | 'Analyzing' | 'AwaitingMapping' | 'Importing' | 'Ready' | 'Failed';
export type DatasetFileFormat = 'Csv' | 'Xlsx';
export type DatasetFieldType = 'Date' | 'Decimal' | 'Text';

/** `columns`: trường chuẩn → tên cột trong file; `extraColumns`: cột giữ nguyên văn vào `extra`. */
export interface DatasetSchema {
  culture: string;
  dateFormat: string | null;
  columns: Record<string, string>;
  extraColumns: string[];
}

export interface DatasetSummary {
  id: string;
  name: string;
  description: string | null;
  currentVersionId: string | null;
  rowCount: number | null;
  minDate: string | null;
  maxDate: string | null;
  lastImportedAt: string | null;
  createdAt: string;
}

export interface Dataset {
  id: string;
  name: string;
  description: string | null;
  sourceType: string;
  schema: DatasetSchema | null;
  currentVersionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DatasetField {
  key: string;
  type: DatasetFieldType;
  required: boolean;
  label: string;
}

export interface DetectedColumns {
  headers: string[];
  suggestedMapping: DatasetSchema;
  sampleRows: (string | null)[][];
}

/** `row`: số dòng trong file (dòng tiêu đề = 1). */
export interface RowError {
  row: number;
  column: string | null;
  value: string | null;
  message: string;
}

export interface ImportErrorReport {
  totalErrors: number;
  message: string | null;
  errors: RowError[];
}

export interface DatasetVersionSummary {
  id: string;
  status: DatasetVersionStatus;
  originalFileName: string;
  fileSize: number;
  format: DatasetFileFormat;
  rowCount: number | null;
  isCurrent: boolean;
  createdAt: string;
  completedAt: string | null;
}

export interface DatasetVersion extends DatasetVersionSummary {
  datasetId: string;
  errorReport: ImportErrorReport | null;
  detectedColumns: DetectedColumns | null;
  mapping: DatasetSchema | null;
  startedAt: string | null;
}

export interface FactRow {
  txnDate: string;
  revenue: number;
  productCode: string | null;
  productName: string | null;
  category: string | null;
  region: string | null;
  channel: string | null;
  customerSegment: string | null;
  quantity: number | null;
  cost: number | null;
  discount: number | null;
  extra: Record<string, string | null> | null;
}

export interface DatasetPreview {
  versionId: string | null;
  rows: FactRow[];
}

/** Worker đang làm việc với version: cần poll. */
export const isBusy = (status: DatasetVersionStatus | undefined) =>
  status === 'Pending' || status === 'Analyzing' || status === 'Importing';
