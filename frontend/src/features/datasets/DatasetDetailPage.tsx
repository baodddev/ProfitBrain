import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, BarChart3, MessageSquareText } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { PageHeader } from '@/components/ui/PageHeader';
import { Panel } from '@/components/ui/Panel';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { Spinner } from '@/components/ui/Spinner';
import { Can } from '@/features/me/Can';
import { cn } from '@/lib/cn';
import { formatDateTime, formatNumber } from '@/lib/format';
import { datasetKeys, deleteDataset, getDataset, getPreview, listVersions } from './api';
import { PreviewTable } from './PreviewTable';
import { isBusy } from './types';
import { UploadDropzone } from './UploadDropzone';
import { VersionHistory } from './VersionHistory';

const linkClass = 'text-accent hover:text-accent-strong font-medium hover:underline underline-offset-4';

function SectionTitle({ children }: { children: string }) {
  return <h2 className="font-display text-ink mb-4 text-xl font-semibold tracking-tight">{children}</h2>;
}

/** `/datasets/:id` — tải file lên, nhắc lần nhập đang dở, xem trước 100 dòng, lịch sử, xóa. */
export function DatasetDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const dataset = useQuery({
    queryKey: datasetKeys.detail(id),
    queryFn: ({ signal }) => getDataset(id, signal),
  });
  // Trang 1 của lịch sử cũng cho biết có version nào đang dở (chờ ghép cột / đang xử lý) để nhắc người dùng.
  const latest = useQuery({
    queryKey: datasetKeys.versions(id, 1),
    queryFn: ({ signal }) => listVersions(id, 1, signal),
  });
  const preview = useQuery({
    queryKey: datasetKeys.preview(id),
    queryFn: ({ signal }) => getPreview(id, signal),
  });

  const remove = useMutation({
    mutationFn: () => deleteDataset(id),
    onSuccess: async () => {
      toast.success('Đã xóa dataset. Dữ liệu được dọn trong nền.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: datasetKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['dashboard', 'datasets'] }),
      ]);
      void navigate('/datasets', { replace: true });
    },
    onError: (e) => {
      setConfirmDelete(false);
      toast.error(errorMessage(e));
    },
  });

  if (dataset.isPending) return <Spinner />;
  if (dataset.isError)
    return (
      <EmptyState
        title={errorMessage(dataset.error)}
        action={
          <Link to="/datasets" className={linkClass}>
            Về danh sách dataset
          </Link>
        }
      />
    );

  const pending = latest.data?.items.find((v) => v.status === 'AwaitingMapping' || isBusy(v.status));
  const currentVersion = latest.data?.items.find((v) => v.isCurrent);
  const schema = dataset.data.schema;
  const mappedEntries = schema ? Object.entries(schema.columns).filter(([, col]) => col) : [];

  return (
    <div className="space-y-7">
      <div>
        <PageHeader
          title={dataset.data.name}
          description={dataset.data.description}
          stats={[
            {
              label: 'Số dòng hiện hành',
              value: currentVersion?.rowCount != null ? formatNumber(currentVersion.rowCount) : '—',
            },
            {
              label: 'Cột chuẩn đã ghép',
              value: schema ? formatNumber(mappedEntries.length) : '—',
            },
            {
              label: 'Cập nhật gần nhất',
              value: formatDateTime(dataset.data.updatedAt),
            },
          ]}
          actions={
            <>
              <Link
                to="/datasets"
                className={`${linkClass} inline-flex items-center gap-1.5 self-center text-sm`}
              >
                <ArrowLeft aria-hidden className="size-4" />
                Danh sách
              </Link>
              {dataset.data.currentVersionId && (
                <>
                  <Can permission={Permissions.KpiRead}>
                    <Link
                      to={`/dashboard?dataset=${id}`}
                      className="bg-paper-3 text-ink hover:bg-rule rounded-control inline-flex h-10 items-center gap-2 px-4 text-sm font-medium transition-colors duration-150"
                    >
                      <BarChart3 aria-hidden className="size-4" />
                      Tổng quan
                    </Link>
                  </Can>
                  <Can permission={Permissions.AnalysisUse}>
                    <Link
                      to={`/analysis?dataset=${id}`}
                      className="bg-paper-3 text-ink hover:bg-rule rounded-control inline-flex h-10 items-center gap-2 px-4 text-sm font-medium transition-colors duration-150"
                    >
                      <MessageSquareText aria-hidden className="size-4" />
                      Phân tích AI
                    </Link>
                  </Can>
                </>
              )}
              <Can permission={Permissions.DatasetWrite}>
                <Button variant="secondary" onClick={() => setConfirmDelete(true)}>
                  Xóa dataset
                </Button>
              </Can>
            </>
          }
        />

        {pending && (
          <Link
            to={`/datasets/${id}/versions/${pending.id}`}
            className="rounded-panel bg-warning-wash text-ink hover:bg-warning-wash/70 -mt-4 flex items-center justify-between gap-3 px-5 py-4 font-medium transition-colors duration-150"
          >
            {pending.status === 'AwaitingMapping'
              ? `Tiếp tục ghép cột cho ${pending.originalFileName}`
              : `Đang xử lý ${pending.originalFileName}, xem tiến độ`}
            <ArrowRight aria-hidden className="text-warning size-5 shrink-0" />
          </Link>
        )}
      </div>

      <Can permission={Permissions.DatasetWrite}>
        <details
          id="dataset-upload"
          open={!dataset.data.currentVersionId}
          className="border-rule bg-paper-2 rounded-panel border px-4 py-3 sm:px-5"
        >
          <summary className="text-ink cursor-pointer py-1 text-sm font-semibold">Tải dữ liệu lên</summary>
          <div className="mt-3">
            <UploadDropzone
              datasetId={id}
              onUploaded={(versionId) => void navigate(`/datasets/${id}/versions/${versionId}`)}
            />
          </div>
        </details>
      </Can>

      <section>
        <SectionTitle>Xem trước 100 dòng đầu</SectionTitle>
        {preview.isPending ? (
          <TableSkeleton rows={4} columns={6} label="Đang tải dữ liệu xem trước…" />
        ) : preview.isError ? (
          <ErrorBanner message={errorMessage(preview.error)} onRetry={() => void preview.refetch()} />
        ) : preview.data.rows.length === 0 ? (
          <EmptyState title="Chưa có dữ liệu" description="Tải một file lên và chờ nhập xong để xem trước." />
        ) : (
          <PreviewTable rows={preview.data.rows} />
        )}
      </section>

      <div
        className={cn(
          'grid items-start gap-5',
          schema && mappedEntries.length > 0 && 'xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]',
        )}
      >
        <section className="min-w-0">
          <SectionTitle>Lịch sử tải lên</SectionTitle>
          <VersionHistory datasetId={id} />
        </section>
        {schema && mappedEntries.length > 0 && (
          <Panel
            title="Cấu hình ghép cột mặc định"
            description={`Kiểu số & ngày: ${schema.culture} · Định dạng ngày: ${schema.dateFormat || 'Tự nhận'}. File có cùng tiêu đề sẽ tự động dùng cấu hình này.`}
          >
            <ul className="divide-rule divide-y text-sm">
              {mappedEntries.map(([fieldKey, header]) => (
                <li key={fieldKey} className="grid grid-cols-2 gap-2 py-2.5 first:pt-0">
                  <span className="text-muted [overflow-wrap:anywhere]">{fieldKey}</span>
                  <span className="text-ink font-medium [overflow-wrap:anywhere]">{header}</span>
                </li>
              ))}
            </ul>
            {schema.extraColumns.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {schema.extraColumns.map((extra) => (
                  <Badge key={extra} tone="info">
                    + {extra}
                  </Badge>
                ))}
              </div>
            )}
          </Panel>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Xóa dataset ${dataset.data.name}?`}
        description="Toàn bộ dữ liệu và file đã tải lên sẽ bị xóa. Không hoàn tác được."
        confirmLabel="Xóa"
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
