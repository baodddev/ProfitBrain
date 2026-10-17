import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { errorMessage } from '@/api/errors';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { formatBytes, formatDateTime, formatNumber } from '@/lib/format';
import { datasetKeys } from './api';
import { ErrorReport } from './ErrorReport';
import { MappingForm } from './MappingForm';
import { useDatasetVersion } from './useDatasetVersion';
import { VersionStatusBadge } from './VersionStatusBadge';

const BUSY_TEXT = {
  Pending: 'Đang chờ xử lý…',
  Analyzing: 'Đang phân tích file…',
  Importing: 'Đang nhập dữ liệu…',
} as const;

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
        <p role="alert" className="bg-danger-wash text-danger rounded-panel px-5 py-4">
          {errorMessage(version.error)}
        </p>
      </>
    );

  const v = version.data;
  return (
    <>
      <PageHeader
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
      {(v.status === 'Pending' || v.status === 'Analyzing' || v.status === 'Importing') && (
        <div role="status" className="rounded-panel bg-paper-2 text-ink flex items-center gap-3 px-6 py-6">
          <Spinner className="text-accent size-5" />
          {BUSY_TEXT[v.status]}
        </div>
      )}
      {v.status === 'AwaitingMapping' && <MappingForm datasetId={id} version={v} />}
      {v.status === 'Ready' && (
        <div className="rounded-panel bg-success-wash flex items-center gap-4 px-6 py-6">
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
