import { apiUpload } from '@/api/client';
import { formatBytes } from '@/lib/format';

/** Khớp `DatasetLimits.MaxFileBytes` của backend. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const EXTENSIONS = ['.csv', '.xlsx'];

/** Chặn trước khi gửi: file quá lớn có thể bị Kestrel cắt kết nối (trình duyệt chỉ thấy lỗi mạng). */
export function validateUploadFile(file: File): string | null {
  const name = file.name.toLowerCase();
  if (!EXTENSIONS.some((ext) => name.endsWith(ext) && name.length > ext.length))
    return 'Chỉ nhận file .csv (UTF-8) hoặc .xlsx.';
  if (file.size === 0) return 'File rỗng.';
  if (file.size > MAX_UPLOAD_BYTES) return `File ${formatBytes(file.size)} vượt quá giới hạn 50 MB.`;
  return null;
}

export function uploadDatasetFile(
  datasetId: string,
  file: File,
  opts: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
) {
  const form = new FormData();
  form.append('file', file, file.name);
  return apiUpload<{ versionId: string }>(`/datasets/${datasetId}/uploads`, form, opts);
}
