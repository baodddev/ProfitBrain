import { UploadCloud } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/format';
import { uploadDatasetFile, validateUploadFile } from './upload';

type UploadState =
  | { kind: 'idle' }
  | { kind: 'uploading'; file: File; progress: number }
  | { kind: 'error'; message: string };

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
          'rounded-panel has-focus-visible:outline-focus flex cursor-pointer flex-col items-start px-6 py-8 transition-colors duration-150 has-focus-visible:outline-2 sm:flex-row sm:items-center sm:gap-5',
          dragging ? 'bg-accent-wash' : 'bg-paper-3 hover:bg-accent-wash',
        )}
      >
        <UploadCloud aria-hidden className="text-accent mb-3 size-8 shrink-0 sm:mb-0" strokeWidth={1.75} />
        <span>
          <span className="text-ink block font-medium">Kéo thả file vào đây hoặc bấm để chọn</span>
          <span className="text-muted mt-1 block text-sm">
            .csv (UTF-8) hoặc .xlsx, tối đa 50 MB. Dữ liệu mới thay thế toàn bộ dữ liệu cũ.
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
