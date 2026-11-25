import { FileText } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { DateField } from '@/components/ui/DateField';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { useBreakdown, useDatasetOptions } from '@/features/dashboard/api';
import { Can } from '@/features/me/Can';
import { cn } from '@/lib/cn';
import { formatDateOnly, formatDateTime } from '@/lib/format';
import { useCreateReport, useReports } from './api';
import { ReportDetail } from './ReportDetail';
import type { ReportStatus } from './types';

const STATUS: Record<ReportStatus, { label: string; tone: BadgeTone }> = {
  Pending: { label: 'Đang tạo', tone: 'info' },
  Completed: { label: 'Hoàn tất', tone: 'success' },
  Failed: { label: 'Thất bại', tone: 'danger' },
};

/** `/reports/:reportId?` — tách vùng tạo, danh mục và nội dung đang đọc. */
export function ReportsPage() {
  const { reportId } = useParams();
  const reports = useReports();

  return (
    <>
      <PageHeader
        title="Báo cáo"
        description="Tổng hợp kết quả bán hàng theo kỳ và tải báo cáo PDF hoặc Excel."
        actions={
          reportId && (
            <a href="#report-output" className="text-accent text-sm font-semibold hover:underline">
              Đến kết quả báo cáo
            </a>
          )
        }
      />
      <Can permission={Permissions.ReportExport}>
        <NewReportForm />
      </Can>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(15rem,0.36fr)_minmax(0,1fr)]">
        <aside className="rounded-panel border-rule bg-paper-2 flex min-w-0 flex-col overflow-hidden border lg:sticky lg:top-20">
          <div>
            <div className="p-3">
              <h2 className="text-ink mb-2 px-2 text-base font-bold">
                Danh mục báo cáo {reports.data ? `(${reports.data.length})` : ''}
              </h2>
              {reports.isPending ? (
                <div role="status" aria-label="Đang tải danh sách báo cáo…" className="space-y-2">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : reports.isError ? (
                <ErrorBanner
                  message="Không tải được danh sách báo cáo."
                  onRetry={() => void reports.refetch()}
                />
              ) : (
                <nav aria-label="Danh sách báo cáo">
                  <ul className="max-h-[26rem] space-y-1 overflow-y-auto">
                    {reports.data.map((r) => (
                      <li key={r.id}>
                        <NavLink
                          to={`/reports/${r.id}`}
                          className={({ isActive }) =>
                            cn(
                              'rounded-control relative block px-3 py-3 text-sm transition-colors duration-150',
                              isActive
                                ? 'bg-paper-3 text-ink before:bg-accent before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full'
                                : 'text-ink-2 hover:bg-paper-3/65',
                            )
                          }
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-ink min-w-0 font-semibold [overflow-wrap:anywhere]">
                              {r.datasetName}
                            </span>
                            <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                          </span>
                          <span className="text-muted text-label mt-0.5 block truncate">
                            {formatDateOnly(r.from)} – {formatDateOnly(r.to)}
                            {r.region ? ` · ${r.region}` : ''}
                          </span>
                          <span className="text-muted text-label block">{formatDateTime(r.createdAt)}</span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
            </div>
          </div>
        </aside>
        {reportId ? (
          <div id="report-output" className="min-w-0 scroll-mt-20" tabIndex={-1}>
            <ReportDetail key={reportId} id={reportId} />
          </div>
        ) : (
          <EmptyState
            icon={FileText}
            title={reports.data?.length ? 'Chọn một báo cáo' : 'Chưa có báo cáo'}
            description={
              reports.data?.length
                ? 'Chọn một báo cáo trong danh mục để xem kết quả.'
                : 'Kết quả sẽ xuất hiện tại đây sau khi báo cáo được tạo.'
            }
          />
        )}
      </div>
    </>
  );
}

function NewReportForm() {
  const datasets = useDatasetOptions();
  const create = useCreateReport();
  const navigate = useNavigate();
  const lastYear = new Date().getFullYear() - 1;
  const usable = (datasets.data ?? []).filter((d) => d.currentVersionId);
  const [picked, setPicked] = useState('');
  const [from, setFrom] = useState(`${lastYear}-01-01`);
  const [to, setTo] = useState(`${lastYear}-12-31`);
  const [region, setRegion] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);
  const selectedDataset = usable.find((d) => d.id === picked) ?? usable[0];
  const datasetId = selectedDataset?.id ?? '';
  const regions = useBreakdown(
    datasetId && from && to && from <= to ? { datasetId, from, to } : null,
    'region',
  );
  // Đổi dataset/kỳ mà khu vực đã chọn không còn trong danh sách thì coi như "Tất cả", đúng như ô chọn đang hiện.
  const effectiveRegion = regions.data?.some((r) => r.key === region) ? region : '';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!datasetId) return;
    if (from > to) {
      setRangeError('Ngày bắt đầu phải trước ngày kết thúc.');
      return;
    }
    setRangeError(null);
    create.mutate(
      { datasetId, from, to, region: effectiveRegion || undefined },
      { onSuccess: ({ id }) => void navigate(`/reports/${id}`) },
    );
  };

  return (
    <form
      onSubmit={submit}
      className="rounded-panel border-rule bg-paper-2 mb-5 space-y-3 border px-4 py-4 sm:px-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-section text-ink font-bold">Tạo báo cáo mới</h2>
        {selectedDataset?.minDate && selectedDataset?.maxDate && (
          <button
            type="button"
            onClick={() => {
              setFrom(selectedDataset.minDate!);
              setTo(selectedDataset.maxDate!);
              setRangeError(null);
            }}
            className="text-accent hover:text-accent-strong text-label font-medium hover:underline"
          >
            Theo kỳ dữ liệu
          </button>
        )}
      </div>
      <div className="grid items-end gap-3 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1.5fr)_minmax(0,0.75fr)_auto]">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Dữ liệu</span>
          <Select value={datasetId} onChange={(e) => setPicked(e.target.value)} disabled={!usable.length}>
            {usable.length === 0 && <option value="">Chưa có dữ liệu sẵn sàng</option>}
            {usable.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <div className="flex min-w-0 flex-col gap-1 text-sm">
            <label className="text-muted" htmlFor="reports-date-0">
              Từ ngày
            </label>
            <DateField
              id="reports-date-0"
              pickerLabel={'Mở lịch từ ngày'}
              type="date"
              value={from}
              onValueChange={(value) => {
                setFrom(value);
                setRangeError(null);
              }}
              required
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1 text-sm">
            <label className="text-muted" htmlFor="reports-date-1">
              Đến ngày
            </label>
            <DateField
              id="reports-date-1"
              pickerLabel={'Mở lịch đến ngày'}
              type="date"
              value={to}
              onValueChange={(value) => {
                setTo(value);
                setRangeError(null);
              }}
              required
            />
          </div>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Khu vực</span>
          <Select value={effectiveRegion} onChange={(e) => setRegion(e.target.value)}>
            <option value="">Tất cả</option>
            {(regions.data ?? [])
              .filter((r) => r.key)
              .map((r) => (
                <option key={r.key} value={r.key!}>
                  {r.key}
                </option>
              ))}
          </Select>
        </label>
        <Button type="submit" loading={create.isPending} disabled={!datasetId}>
          Tạo báo cáo
        </Button>
      </div>
      {(rangeError || create.isError) && (
        <p role="alert" className="text-danger text-sm">
          {rangeError ?? errorMessage(create.error)}
        </p>
      )}
    </form>
  );
}
