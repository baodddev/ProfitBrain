import { UploadCloud } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/format';
import { uploadDatasetFile, validateUploadFile } from './upload';

type UploadState =
  { kind: 'idle' } | { kind: 'uploading'; file: File; progress: number } | { kind: 'error'; message: string };

/** Kéo thả hoặc chọn một file CSV/XLSX; kiểm tra đuôi và dung lượng trước khi gửi, có tiến độ và nút hủy. */
export function UploadDropzone({
  datasetId,
  onUploaded,
}: {
  datasetId: string;
  onUploaded: (versionId: string) => void;
}) {
  const [state, setState] = useState<UploadState>({ kind: 'idle' });
  const [dragging, setDragging] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []); // rời trang thì hủy upload

  const start = async (file: File) => {
    const invalid = validateUploadFile(file);
    if (invalid) return setState({ kind: 'error', message: invalid });
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ kind: 'uploading', file, progress: 0 });
    try {
      const { versionId } = await uploadDatasetFile(datasetId, file, {
        signal: controller.signal,
        onProgress: (progress) => setState({ kind: 'uploading', file, progress }),
      });
      setState({ kind: 'idle' });
      onUploaded(versionId);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return setState({ kind: 'idle' });
      setState({ kind: 'error', message: errorMessage(e) });
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void start(file);
  };

  if (state.kind === 'uploading') {
    const percent = Math.round(state.progress * 100);
    return (
      <div className="rounded-panel bg-paper-3 px-6 py-6">
        <div className="mb-3 flex flex-wrap justify-between gap-2 text-sm">
          <span className="text-ink font-medium [overflow-wrap:anywhere]">{state.file.name}</span>
          <span className="text-muted">
            {percent}% · {formatBytes(state.file.size)}
          </span>
        </div>
        <div
          className="bg-paper-2 h-2 overflow-hidden rounded-full"
          role="progressbar"
          aria-label="Tiến độ tải lên"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="bg-accent h-full transition-[width] duration-150"
            style={{ width: `${state.progress * 100}%` }}
          />
        </div>
        <Button variant="ghost" size="sm" className="mt-4 -ml-3" onClick={() => abortRef.current?.abort()}>
          Hủy tải lên
        </Button>
      </div>
    );
  }

  return (
    <div>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'rounded-panel shadow-lift has-focus-visible:outline-focus flex cursor-pointer flex-col items-start border-2 border-dashed px-6 py-7 transition-colors duration-150 has-focus-visible:outline-2 sm:flex-row sm:items-center sm:justify-between sm:gap-5',
          dragging
            ? 'border-accent bg-accent-wash'
            : 'border-rule-2 bg-paper-2 hover:border-accent/60 hover:bg-accent-wash/40',
        )}
      >
        <span className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <span
            aria-hidden
            className="bg-accent-wash border-accent/25 text-accent rounded-panel flex size-12 shrink-0 items-center justify-center border"
          >
            <UploadCloud className="size-6" strokeWidth={1.85} />
          </span>
          <span>
            <span className="text-ink block font-semibold">Kéo thả file vào đây hoặc bấm để chọn</span>
            <span className="text-muted mt-1 block text-sm">
              .csv (UTF-8) hoặc .xlsx, tối đa 50 MB. Dữ liệu mới thay thế toàn bộ dữ liệu cũ.
            </span>
          </span>
        </span>
        <span aria-hidden className="mt-3 flex flex-wrap items-center gap-1.5 sm:mt-0">
          <span className="border-rule bg-paper-3 text-ink-2 rounded-tag border px-2 py-1 text-xs font-medium">
            CSV UTF-8
          </span>
          <span className="border-rule bg-paper-3 text-ink-2 rounded-tag border px-2 py-1 text-xs font-medium">
            XLSX ≤ 50 MB
          </span>
        </span>
        <input
          type="file"
          aria-label="Chọn file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // cho phép chọn lại cùng một file
            if (file) void start(file);
          }}
        />
      </label>
      {state.kind === 'error' && (
        <p role="alert" className="text-danger mt-2 text-sm">
          {state.message}
        </p>
      )}
    </div>
  );
}
