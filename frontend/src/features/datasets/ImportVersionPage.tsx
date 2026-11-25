import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BarChart3, CheckCircle2, MessageSquareText } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { Can } from '@/features/me/Can';
import { cn } from '@/lib/cn';
import { formatBytes, formatDateTime, formatNumber } from '@/lib/format';
import { datasetKeys } from './api';
import { ErrorReport } from './ErrorReport';
import { MappingForm } from './MappingForm';
import type { DatasetVersionStatus } from './types';
import { useDatasetVersion } from './useDatasetVersion';
import { VersionStatusBadge } from './VersionStatusBadge';

const BUSY_TEXT = {
  Pending: 'Đang chờ xử lý…',
  Analyzing: 'Đang phân tích file…',
  Importing: 'Đang nhập dữ liệu…',
} as const;

const STEPS = [
  { key: 'upload', label: '1. Tải file lên' },
  { key: 'analyze', label: '2. Phân tích cột' },
  { key: 'map', label: '3. Ghép cột' },
  { key: 'import', label: '4. Nhập dữ liệu' },
] as const;

function activeStepIndex(status: DatasetVersionStatus): number {
  switch (status) {
    case 'Pending':
    case 'Analyzing':
      return 1;
    case 'AwaitingMapping':
      return 2;
    case 'Importing':
    case 'Failed':
      return 3;
    case 'Ready':
      return 4;
  }
}

function ImportStepper({ status }: { status: DatasetVersionStatus }) {
  const current = activeStepIndex(status);
  const isFailed = status === 'Failed';
  return (
    <ol
      aria-label="Tiến trình nhập dữ liệu"
      className="border-rule bg-paper-2 rounded-panel mb-6 grid grid-cols-2 gap-px overflow-hidden border sm:grid-cols-4"
    >
      {STEPS.map((s, idx) => {
        const done = idx < current;
        const active = idx === current;
        return (
          <li
            key={s.key}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex items-center justify-between gap-2 border-b-2 px-3 py-4 text-sm font-medium sm:px-4',
              done
                ? 'border-accent/55 bg-accent-wash text-accent-strong'
                : active && isFailed
                  ? 'border-danger bg-danger-wash text-danger-strong'
                  : active
                    ? 'border-accent bg-paper-2 text-ink font-semibold'
                    : 'border-rule bg-paper-3/45 text-muted',
            )}
          >
            <span>{s.label}</span>
            {done && <CheckCircle2 aria-hidden className="text-accent size-4 shrink-0" />}
          </li>
        );
      })}
    </ol>
  );
}

/** `/datasets/:id/versions/:versionId` — theo dõi một lần nhập: poll trạng thái, ghép cột, kết quả hoặc lỗi. */
export function ImportVersionPage() {
  const { id = '', versionId = '' } = useParams();
  const queryClient = useQueryClient();
  const version = useDatasetVersion(id, versionId);
  const status = version.data?.status;

  // Version xong (Ready/Failed) thì làm mới trang chi tiết, danh sách dataset và bộ chọn dữ liệu của dashboard.
  useEffect(() => {
    if (status === 'Ready' || status === 'Failed') {
      void queryClient.invalidateQueries({ queryKey: ['datasets', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard', 'datasets'] });
      // detail(id) là tiền tố của chính query version này: loại nó ra để không tải lại version vừa xong
      void queryClient.invalidateQueries({
        queryKey: datasetKeys.detail(id),
        predicate: (q) => q.queryKey[3] !== 'version',
      });
    }
  }, [status, id, queryClient]);

  const back = (
    <Link
      to={`/datasets/${id}`}
      className="text-accent hover:text-accent-strong inline-flex items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline"
    >
      <ArrowLeft aria-hidden className="size-4" />
      Về dataset
    </Link>
  );

  if (version.isPending) return <Spinner />;
  if (version.isError)
    return (
      <>
        <PageHeader title="Lần nhập dữ liệu" actions={back} />
        <ErrorBanner message={errorMessage(version.error)} />
      </>
    );

  const v = version.data;
  return (
    <>
      <PageHeader
        detail
        title={v.originalFileName}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <VersionStatusBadge status={v.status} />
            <span className="text-muted">
              {formatBytes(v.fileSize)} · tải lên {formatDateTime(v.createdAt)}
            </span>
          </span>
        }
        actions={back}
      />
      <ImportStepper status={v.status} />
      {(v.status === 'Pending' || v.status === 'Analyzing' || v.status === 'Importing') && (
        <div role="status" className="rounded-panel bg-paper-2 text-ink flex items-center gap-3 px-6 py-6">
          <Spinner className="text-accent size-5" />
          {BUSY_TEXT[v.status]}
        </div>
      )}
      {v.status === 'AwaitingMapping' && <MappingForm datasetId={id} version={v} />}
      {v.status === 'Ready' && (
        <div className="rounded-panel bg-success-wash flex flex-col gap-4 px-6 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <CheckCircle2 aria-hidden className="text-success size-7 shrink-0" />
            <div>
              <p className="text-ink font-display text-lg font-semibold">
                Đã nhập {formatNumber(v.rowCount)} dòng
              </p>
              <Link
                to={`/datasets/${id}`}
                className="text-accent hover:text-accent-strong text-sm font-medium underline-offset-4 hover:underline"
              >
                Xem dữ liệu
              </Link>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Can permission={Permissions.KpiRead}>
              <Link
                to={`/dashboard?dataset=${id}`}
                className="bg-paper-2 text-ink hover:bg-paper-3 rounded-control inline-flex h-9 items-center gap-2 px-3.5 text-sm font-medium transition-colors duration-150"
              >
                <BarChart3 aria-hidden className="size-4" />
                Mở Tổng quan
              </Link>
            </Can>
            <Can permission={Permissions.AnalysisUse}>
              <Link
                to={`/analysis?dataset=${id}`}
                className="bg-accent text-accent-ink hover:bg-accent-strong rounded-control inline-flex h-9 items-center gap-2 px-3.5 text-sm font-medium transition-colors duration-150"
              >
                <MessageSquareText aria-hidden className="size-4" />
                Hỏi AI Agent
              </Link>
            </Can>
          </div>
        </div>
      )}
      {v.status === 'Failed' && (
        <div className="space-y-4">
          <p className="text-ink-2">Lần nhập này không thành công. Dữ liệu đang dùng không thay đổi.</p>
          {v.errorReport && <ErrorReport report={v.errorReport} />}
        </div>
      )}
    </>
  );
}
